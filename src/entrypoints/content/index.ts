import './style.css'
import * as BrowserRuntime from '@effect/platform-browser/BrowserRuntime'
import {
  Array,
  DateTime,
  Effect,
  Layer,
  Option,
  Schedule,
  Stream,
  SubscriptionRef,
} from 'effect'
import { FetchHttpClient } from 'effect/http'
import { defineContentScript } from 'wxt/utils/define-content-script'

import * as Store from '#/store.ts'
import * as XApi from '#/x-api.ts'

import * as Timeline from './timeline.ts'

const program = Effect.gen(function* () {
  const store = yield* Store.Store
  const api = yield* XApi.XApi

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

  const lookUp = Effect.fnUntraced(
    function* (handle: string) {
      const { basedIn, limitedUntil } = yield* api.lookUp(handle)
      yield* store.setAccount(handle, {
        basedIn,
        checkedAt: yield* DateTime.now,
      })
      if (Option.isSome(limitedUntil)) {
        yield* store.setPause({
          reason: 'RateLimited',
          until: limitedUntil.value,
        })
      }
    },
    Effect.catchTag('XApiError', (error) =>
      store.setPause({ reason: error.reason, until: error.retryAt })
    )
  )

  // X allows few lookups, so only what the user is about to see gets one
  yield* Effect.gen(function* () {
    const state = yield* SubscriptionRef.get(store.state)
    const now = yield* DateTime.now
    if (
      document.visibilityState === 'hidden' ||
      Option.exists(state.pause, (pause) =>
        DateTime.isGreaterThan(pause.until, now)
      )
    ) {
      return
    }
    yield* Effect.forEach(
      Array.take(Timeline.unknownHandles(state), 3),
      lookUp,
      { concurrency: 'unbounded', discard: true }
    )
  }).pipe(Effect.repeat(Schedule.spaced('1 second')))
})

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  main: (context) => {
    program.pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(
          Store.layer,
          XApi.layer.pipe(Layer.provide(FetchHttpClient.layer))
        )
      ),
      // An update of the extension leaves this script without its storage
      Effect.raceFirst(
        Effect.callback<void>((resume) => {
          context.onInvalidated(() => {
            resume(Effect.void)
          })
        })
      ),
      BrowserRuntime.runMain
    )
  },
})
