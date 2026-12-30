import { describe, it } from '@effect/vitest'
import { assertNone, deepStrictEqual, strictEqual } from '@effect/vitest/utils'
import { DateTime, Effect, Option } from 'effect'
import { HttpClient, HttpClientResponse } from 'effect/http'

import * as XApi from '#/x-api.ts'

// The test clock starts at the epoch
const RESET_SECONDS = 600
const reset = DateTime.makeUnsafe(RESET_SECONDS * 1000)

const about = (basedIn: string | null) => ({
  data: {
    user_result_by_screen_name: {
      result: {
        __typename: 'User',
        about_profile: { account_based_in: basedIn },
      },
    },
  },
})

const lookUp = (
  body: unknown,
  init: ResponseInit = {},
  token: Option.Option<string> = Option.some('token')
) =>
  XApi.XApi.make(Effect.succeed('bearer'), Effect.succeed(token)).pipe(
    Effect.flatMap((api) => api.lookUp('jack')),
    Effect.provideService(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.succeed(
          HttpClientResponse.fromWeb(request, Response.json(body, init))
        )
      )
    )
  )

describe('lookUp', () => {
  it.effect('returns where X says the account is based', () =>
    Effect.gen(function* () {
      deepStrictEqual(yield* lookUp(about('Germany')), {
        basedIn: Option.some('Germany'),
        limitedUntil: Option.none(),
      })
    })
  )

  it.effect.each([
    { name: 'no location', body: about(null) },
    {
      name: 'no about profile',
      body: {
        data: {
          user_result_by_screen_name: {
            result: { __typename: 'UserUnavailable' },
          },
        },
      },
    },
    { name: 'no user', body: { data: {} } },
  ])('returns none for an account with $name', ({ body }) =>
    Effect.gen(function* () {
      assertNone((yield* lookUp(body)).basedIn)
    })
  )

  it.effect.each([
    { remaining: '6', limitedUntil: Option.none() },
    { remaining: '5', limitedUntil: Option.some(reset) },
  ])(
    'asks to stop only while few lookups remain ($remaining)',
    ({ remaining, limitedUntil }) =>
      Effect.gen(function* () {
        const result = yield* lookUp(about('Germany'), {
          headers: {
            'x-rate-limit-remaining': remaining,
            'x-rate-limit-reset': `${RESET_SECONDS}`,
          },
        })
        deepStrictEqual(result.limitedUntil, limitedUntil)
      })
  )

  it.effect('fails until the reset once X limits lookups', () =>
    Effect.gen(function* () {
      const error = yield* lookUp(
        {},
        {
          status: 429,
          headers: { 'x-rate-limit-reset': `${RESET_SECONDS}` },
        }
      ).pipe(Effect.flip)
      strictEqual(error.reason._tag, 'RateLimitedError')
      deepStrictEqual(error.retryAt, reset)
    })
  )

  it.effect.each([
    { status: 500, body: {}, reason: 'UnavailableError' },
    {
      status: 200,
      body: { errors: [{ message: 'Timeout' }], data: {} },
      reason: 'UnavailableError',
    },
    { status: 404, body: {}, reason: 'UnsupportedError' },
    { status: 200, body: { user: {} }, reason: 'UnsupportedError' },
  ])(
    'fails with $reason on status $status with $body',
    ({ status, body, reason }) =>
      Effect.gen(function* () {
        const error = yield* lookUp(body, { status }).pipe(Effect.flip)
        strictEqual(error.reason._tag, reason)
      })
  )

  it.effect('fails as signed out without a session', () =>
    Effect.gen(function* () {
      const error = yield* lookUp(about('Germany'), {}, Option.none()).pipe(
        Effect.flip
      )
      strictEqual(error.reason._tag, 'SignedOutError')
    })
  )
})
