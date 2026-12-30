import { describe, it } from '@effect/vitest'
import { assertSome, deepStrictEqual } from '@effect/vitest/utils'
import { DateTime, Effect, SubscriptionRef } from 'effect'
import type { Browser } from 'wxt/browser'

import * as Store from '#/store.ts'

const makeArea = (items: Record<string, unknown>) =>
  ({
    get: () => Promise.resolve({ ...items }),
    set: (added: Record<string, unknown>) => {
      Object.assign(items, added)
      return Promise.resolve()
    },
    remove: (keys: ReadonlyArray<string>) => {
      for (const key of keys) {
        delete items[key]
      }
      return Promise.resolve()
    },
    onChanged: { addListener: () => {}, removeListener: () => {} },
  }) as unknown as Browser.storage.StorageArea

const DAY = 24 * 60 * 60_000

const at = (minutes: number) => DateTime.makeUnsafe(minutes * 60_000)

describe('Store', () => {
  it.effect('keeps the longest of pauses set at once', () =>
    Effect.gen(function* () {
      const store = yield* Store.Store.make(makeArea({}))
      const long = { reason: 'RateLimitedError', until: at(15) } as const
      yield* Effect.all(
        [
          store.setPause(long),
          store.setPause({ reason: 'UnavailableError', until: at(1) }),
        ],
        { concurrency: 'unbounded' }
      )
      assertSome(SubscriptionRef.getUnsafe(store.state).pause, long)
    })
  )

  it.effect('forgets accounts that were checked too long ago', () =>
    Effect.gen(function* () {
      const items = {
        'account:old': { basedIn: 'Germany', checkedAt: -31 * DAY },
        'account:recent': { basedIn: 'Germany', checkedAt: -29 * DAY },
        'account:old_unknown': { basedIn: null, checkedAt: -2 * DAY },
      }
      yield* Store.Store.make(makeArea(items))
      deepStrictEqual(Object.keys(items), ['account:recent'])
    })
  )
})
