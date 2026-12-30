import {
  Context,
  DateTime,
  Deferred,
  Duration,
  Effect,
  flow,
  Layer,
  Option,
  pipe,
  Schema,
  String,
} from 'effect'
import {
  Cookies,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from 'effect/http'

import { TOKEN_EVENT } from './token-event.ts'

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
  errors: Schema.optional(Schema.Array(Schema.Unknown)),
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

export class RateLimitedError extends Schema.TaggedError<RateLimitedError>()(
  'RateLimitedError',
  {}
) {
  override get message(): string {
    return 'X allows no more account lookups for now.'
  }
}

export class SignedOutError extends Schema.TaggedError<SignedOutError>()(
  'SignedOutError',
  {}
) {
  override get message(): string {
    return 'X only answers account lookups for a signed-in user.'
  }
}

export class UnavailableError extends Schema.TaggedError<UnavailableError>()(
  'UnavailableError',
  { cause: Schema.Defect() }
) {
  override get message(): string {
    return `X couldn't answer the account lookup: ${globalThis.String(this.cause)}`
  }
}

/** X no longer has the request or answers it in another shape. */
export class UnsupportedError extends Schema.TaggedError<UnsupportedError>()(
  'UnsupportedError',
  { cause: Schema.Defect() }
) {
  override get message(): string {
    return `X changed how accounts are looked up: ${globalThis.String(this.cause)}`
  }
}

export class XApiError extends Schema.TaggedError<XApiError>()('XApiError', {
  reason: Schema.Union([
    RateLimitedError,
    SignedOutError,
    UnavailableError,
    UnsupportedError,
  ]),
  retryAt: Schema.DateTimeUtc,
}) {
  override get message(): string {
    return this.reason.message
  }
}

const fail = Effect.fnUntraced(function* (
  reason: XApiError['reason'],
  wait: Duration.Input
) {
  return yield* new XApiError({
    reason,
    retryAt: DateTime.addDuration(yield* DateTime.now, wait),
  })
})

export class XApi extends Context.Service<XApi>()('flagpost/XApi', {
  make: Effect.fnUntraced(function* (
    /** The token X's web app sends for every visitor, once it is known. */
    bearerToken: Effect.Effect<string>,
    /** The token of the user's session, none if signed out. */
    csrfToken: Effect.Effect<Option.Option<string>>
  ) {
    const http = (yield* HttpClient.HttpClient).pipe(
      HttpClient.mapRequest(
        flow(
          HttpClientRequest.prependUrl('https://x.com/i/api/graphql'),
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

    const request = Effect.fnUntraced(
      function* (handle: string, bearer: string, csrf: string) {
        const now = yield* DateTime.now
        const response = yield* http.get(
          `/${ABOUT_ACCOUNT_QUERY_ID}/AboutAccountQuery`,
          {
            urlParams: {
              variables: yield* Schema.encodeEffect(Variables)({
                screenName: handle,
              }),
            },
            headers: {
              authorization: `Bearer ${bearer}`,
              'x-csrf-token': csrf,
            },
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
          return yield* new XApiError({
            reason: new RateLimitedError(),
            retryAt: reset,
          })
        }

        const { data, errors } = yield* HttpClientResponse.filterStatusOk(
          response
        ).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(AboutAccount)))
        const user = data.user_result_by_screen_name?.result
        if (user == null && errors !== undefined && errors.length > 0) {
          return yield* fail(
            new UnavailableError({ cause: errors }),
            '1 minute'
          )
        }

        const remaining = limit['x-rate-limit-remaining']
        return {
          basedIn: pipe(
            Option.fromNullishOr(user?.about_profile?.account_based_in),
            Option.filter(String.isNonEmpty)
          ),
          limitedUntil:
            remaining !== undefined && remaining <= RESERVED_LOOKUPS
              ? Option.some(reset)
              : Option.none(),
        }
      },
      Effect.timeout('10 seconds'),
      Effect.catchTags({
        HttpClientError: (cause) =>
          cause.reason._tag === 'DecodeError' ||
          (cause.reason._tag === 'StatusCodeError' &&
            [400, 404].includes(cause.reason.response.status))
            ? fail(new UnsupportedError({ cause }), '15 minutes')
            : fail(new UnavailableError({ cause }), '1 minute'),
        SchemaError: (cause) =>
          fail(new UnsupportedError({ cause }), '15 minutes'),
        TimeoutError: (cause) =>
          fail(new UnavailableError({ cause }), '1 minute'),
      }),
      // X's own requests don't carry tracing headers
      Effect.provideService(HttpClient.TracerPropagationEnabled, false)
    )

    /**
     * Where X says the account is based. `limitedUntil` is set once lookups
     * should stop until then.
     */
    const lookUp = Effect.fn('XApi.lookUp')(function* (handle: string) {
      const csrf = yield* csrfToken
      if (Option.isNone(csrf)) {
        return yield* fail(new SignedOutError(), '1 minute')
      }
      return yield* request(handle, yield* bearerToken, csrf.value)
    })

    return { lookUp }
  }),
}) {}

export const layer = Layer.effect(
  XApi,
  Effect.gen(function* () {
    const bearerToken = yield* Deferred.make<string>()
    const listener = (event: Event) => {
      if (event instanceof CustomEvent && String.isString(event.detail)) {
        event.preventDefault()
        Deferred.doneUnsafe(bearerToken, Effect.succeed(event.detail))
      }
    }
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        document.addEventListener(TOKEN_EVENT, listener)
      }),
      () =>
        Effect.sync(() => {
          document.removeEventListener(TOKEN_EVENT, listener)
        })
    )
    return yield* XApi.make(
      Deferred.await(bearerToken),
      Effect.sync(() =>
        Option.fromUndefinedOr(Cookies.parseHeader(document.cookie)['ct0'])
      )
    )
  })
)
