import { describe, it } from '@effect/vitest'
import { deepStrictEqual, strictEqual } from '@effect/vitest/utils'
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
  XApi.XApi.make('bearer', Effect.succeed(token)).pipe(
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
      deepStrictEqual((yield* lookUp(body)).basedIn, Option.none())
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
      const error = yield* Effect.flip(
        lookUp(
          {},
          {
            status: 429,
            headers: { 'x-rate-limit-reset': `${RESET_SECONDS}` },
          }
        )
      )
      strictEqual(error.reason, 'RateLimited')
      deepStrictEqual(error.retryAt, reset)
    })
  )

  it.effect.each([
    { status: 404, body: {} },
    { status: 500, body: {} },
    { status: 200, body: { errors: [{ message: 'Timeout' }] } },
  ])('fails as unavailable on status $status with $body', ({ status, body }) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(lookUp(body, { status }))
      strictEqual(error.reason, 'Unavailable')
    })
  )

  it.effect('fails as signed out without a session', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        lookUp(about('Germany'), {}, Option.none())
      )
      strictEqual(error.reason, 'SignedOut')
    })
  )
})
