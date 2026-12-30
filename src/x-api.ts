import {
  Context,
  DateTime,
  Effect,
  flow,
  Layer,
  Option,
  pipe,
  Schema,
  String,
} from 'effect'
import { HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http'

const ABOUT_ACCOUNT_QUERY_ID = 'XRqGa7EeokUU5kppkh13EA'

/**
 * X allows about 50 lookups in 15 minutes and counts those of its own "About
 * this account" page too, so some are left for it.
 */
const RESERVED_LOOKUPS = 5

const Variables = Schema.fromJsonString(
  Schema.Struct({ screenName: Schema.String })
)

const AboutAccount = Schema.Struct({
  // Each level is missing for some accounts, such as suspended ones
  data: Schema.Struct({
    user_result_by_screen_name: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          result: Schema.optional(
            Schema.NullOr(
              Schema.Struct({
                about_profile: Schema.optional(
                  Schema.NullOr(
                    Schema.Struct({
                      account_based_in: Schema.optional(
                        Schema.NullOr(Schema.String)
                      ),
                    })
                  )
                ),
              })
            )
          ),
        })
      )
    ),
  }),
})

const RateLimitHeaders = Schema.Struct({
  'x-rate-limit-remaining': Schema.optional(Schema.NumberFromString),
  'x-rate-limit-reset': Schema.optional(Schema.NumberFromString),
})

export class XApiError extends Schema.TaggedError<XApiError>()('XApiError', {
  reason: Schema.Literals(['RateLimited', 'SignedOut', 'Unavailable']),
  retryAt: Schema.DateTimeUtc,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    switch (this.reason) {
      case 'RateLimited':
        return 'X allows no more account lookups for now.'
      case 'SignedOut':
        return 'X only answers account lookups for a signed-in user.'
      case 'Unavailable':
        return `The account lookup failed: ${globalThis.String(this.cause)}`
    }
  }
}

export class XApi extends Context.Service<XApi>()('flagpost/XApi', {
  make: Effect.fnUntraced(function* (
    /** The token X's web app sends for every visitor. */
    bearerToken: string,
    /** The token of the user's session, none if signed out. */
    csrfToken: Effect.Effect<Option.Option<string>>
  ) {
    const http = (yield* HttpClient.HttpClient).pipe(
      HttpClient.mapRequest(
        flow(
          HttpClientRequest.prependUrl('https://x.com/i/api/graphql'),
          HttpClientRequest.bearerToken(bearerToken),
          HttpClientRequest.setHeaders({
            // X translates the names of countries
            'accept-language': 'en',
            'x-twitter-active-user': 'yes',
            'x-twitter-auth-type': 'OAuth2Session',
            'x-twitter-client-language': 'en',
          })
        )
      )
    )

    /**
     * Where X says the account is based. `limitedUntil` is set once lookups
     * should stop until then.
     */
    const lookUp = Effect.fn('XApi.lookUp')(
      function* (handle: string) {
        const now = yield* DateTime.now
        const token = yield* csrfToken
        if (Option.isNone(token)) {
          return yield* new XApiError({
            reason: 'SignedOut',
            retryAt: DateTime.add(now, { minutes: 1 }),
          })
        }

        const response = yield* http.get(
          `/${ABOUT_ACCOUNT_QUERY_ID}/AboutAccountQuery`,
          {
            urlParams: {
              variables: yield* Schema.encodeEffect(Variables)({
                screenName: handle,
              }),
            },
            headers: { 'x-csrf-token': token.value },
          }
        )

        const limit =
          yield* HttpClientResponse.schemaHeaders(RateLimitHeaders)(response)
        const reset = pipe(
          Option.fromUndefinedOr(limit['x-rate-limit-reset']),
          Option.flatMap((seconds) => DateTime.make(seconds * 1000)),
          Option.map(DateTime.toUtc),
          Option.filter(DateTime.isGreaterThan(now)),
          Option.getOrElse(() => DateTime.add(now, { minutes: 15 }))
        )
        if (response.status === 429) {
          return yield* new XApiError({ reason: 'RateLimited', retryAt: reset })
        }

        const { data } = yield* HttpClientResponse.filterStatusOk(
          response
        ).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(AboutAccount)))
        const remaining = limit['x-rate-limit-remaining']
        return {
          basedIn: pipe(
            Option.fromNullishOr(
              data.user_result_by_screen_name?.result?.about_profile
                ?.account_based_in
            ),
            Option.filter(String.isNonEmpty)
          ),
          limitedUntil:
            remaining !== undefined && remaining <= RESERVED_LOOKUPS
              ? Option.some(reset)
              : Option.none(),
        }
      },
      Effect.timeout('10 seconds'),
      Effect.catchIf(
        (error) => error._tag !== 'XApiError',
        Effect.fnUntraced(function* (cause) {
          return yield* new XApiError({
            reason: 'Unavailable',
            retryAt: DateTime.add(yield* DateTime.now, { minutes: 1 }),
            cause,
          })
        })
      ),
      // X's own requests don't carry tracing headers
      Effect.provideService(HttpClient.TracerPropagationEnabled, false)
    )

    return { lookUp }
  }),
}) {}

export const layer = Layer.effect(
  XApi,
  XApi.make(
    import.meta.env.WXT_X_BEARER_TOKEN,
    Effect.sync(() =>
      Option.fromUndefinedOr(/(?:^|; )ct0=([^;]+)/.exec(document.cookie)?.[1])
    )
  )
)
