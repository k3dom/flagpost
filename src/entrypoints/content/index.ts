import './style.css'
import * as BrowserRuntime from '@effect/platform-browser/BrowserRuntime'
import {
  Array,
  DateTime,
  Effect,
  Layer,
  Option,
  pipe,
  Schedule,
  Stream,
  SubscriptionRef,
} from 'effect'
import { FetchHttpClient } from 'effect/http'
import { defineContentScript } from 'wxt/utils/define-content-script'

import * as Store from '#/store.ts'
import * as XApi from '#/x-api.ts'

import * as Timeline from './timeline.ts'

const program = Effect.fnUntraced(function* (isInvalid: () => boolean) {
  const store = yield* Store.Store
  const api = yield* XApi.XApi

  // The extension was updated or removed. Without its storage nothing would
  // uncover the posts again.
  yield* Effect.addFinalizer(() => Effect.sync(Timeline.clear))

  const render = () => {
    Timeline.render(SubscriptionRef.getUnsafe(store.state))
  }

  // Renders in the callback, which runs before the browser paints new posts
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new MutationObserver(render)
      observer.observe(document, {
        childList: true,
        characterData: true,
        subtree: true,
      })
      return observer
    }),
    (observer) => Effect.sync(() => observer.disconnect())
  )

  yield* SubscriptionRef.changes(store.state).pipe(
    Stream.runForEach(() => Effect.sync(render)),
    Effect.forkScoped
  )

  // An account X keeps failing for must not hold up the others
  const failures = new Map<string, number>()

  const lookUp = Effect.fnUntraced(
    function* (handle: string) {
      const { basedIn, limitedUntil } = yield* api.lookUp(handle)
      yield* store.setAccount(handle, {
        basedIn,
        checkedAt: yield* DateTime.now,
      })
      if (Option.isSome(limitedUntil)) {
        yield* store.setPause({
          reason: 'RateLimitedError',
          until: limitedUntil.value,
        })
      }
    },
    (effect, handle) =>
      Effect.catchTag(
        effect,
        'XApiError',
        Effect.fnUntraced(function* ({ reason, retryAt }) {
          if (reason._tag === 'UnavailableError') {
            failures.set(handle, (failures.get(handle) ?? 0) + 1)
          }
          yield* store.setPause({ reason: reason._tag, until: retryAt })
        })
      )
  )

  // X allows few lookups, so only what the user is about to see gets one
  yield* Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(store.state)
    const now = yield* DateTime.now
    if (
      document.visibilityState === 'hidden' ||
      Option.isSome(Store.activePause(state, now))
    ) {
      return
    }
    yield* Effect.forEach(
      pipe(
        Timeline.unknownHandles(state),
        Array.filter((handle) => (failures.get(handle) ?? 0) < 3),
        Array.take(3)
      ),
      lookUp,
      { concurrency: 'unbounded', discard: true }
    )
  }).pipe(
    Effect.repeat({
      schedule: Schedule.spaced('1 second'),
      while: () => !isInvalid(),
    })
  )
})

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  main: (context) => {
    program(() => context.isInvalid).pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(
          Store.layer,
          XApi.layer.pipe(Layer.provide(FetchHttpClient.layer))
        )
      ),
      BrowserRuntime.runMain
    )
  },
})
