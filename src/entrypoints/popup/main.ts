import * as BrowserRuntime from '@effect/platform-browser/BrowserRuntime'
import {
  Array,
  DateTime,
  Effect,
  Option,
  pipe,
  Stream,
  SubscriptionRef,
} from 'effect'
import { browser } from 'wxt/browser'

import * as Place from '#/place.ts'
import * as Store from '#/store.ts'

const pauseText = (pause: Store.Pause) => {
  switch (pause.reason) {
    case 'RateLimited':
      return `X limits how many accounts can be looked up. New flags appear again at ${DateTime.formatLocal(pause.until, { timeStyle: 'short' })}.`
    case 'SignedOut':
      return 'Sign in to X to see flags.'
    case 'Unavailable':
      return "Couldn't look up accounts on X. Trying again shortly."
  }
}

const query = <E extends Element>(
  selector: string,
  type: new () => E
): Effect.Effect<E> =>
  Effect.suspend(() => {
    const element = document.querySelector(selector)
    return element instanceof type
      ? Effect.succeed(element)
      : Effect.die(`The popup has no ${selector}`)
  })

const program = Effect.gen(function* () {
  const store = yield* Store.Store
  const pauseElement = yield* query('#pause', HTMLParagraphElement)
  const modeElement = yield* query('#mode', HTMLFieldSetElement)
  const search = yield* query('#search', HTMLInputElement)
  const list = yield* query('#places ul', HTMLUListElement)
  const empty = yield* query('#empty', HTMLParagraphElement)

  const { settings } = yield* SubscriptionRef.get(store.state)

  for (const radio of modeElement.querySelectorAll('input')) {
    radio.checked = radio.value === settings.mode
  }

  const isBlocked = (place: Place.Place) =>
    Array.contains(settings.blocked, place.id)
  // Blocked ones first as the popup opens, without jumping on a change
  const rows = pipe(
    Array.filter(Place.all, isBlocked),
    Array.appendAll(Array.filter(Place.all, (place) => !isBlocked(place))),
    Array.map((place) => {
      const flag = document.createElement('img')
      flag.src = `${browser.runtime.getURL('/')}flags/${place.flag}.svg`
      flag.alt = ''
      flag.loading = 'lazy'
      const name = document.createElement('span')
      name.textContent = place.name
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.value = place.id
      checkbox.checked = isBlocked(place)
      const label = document.createElement('label')
      label.append(flag, name, checkbox)
      const item = document.createElement('li')
      item.append(label)
      return { place, item, checkbox }
    })
  )
  list.append(...Array.map(rows, (row) => row.item))

  yield* Stream.fromEventListener(search, 'input').pipe(
    Stream.runForEach(() =>
      Effect.sync(() => {
        let found = false
        for (const { place, item } of rows) {
          const isMatch = Place.matches(place, search.value)
          item.hidden = !isMatch
          found ||= isMatch
        }
        empty.hidden = found
      })
    ),
    Effect.forkScoped
  )

  yield* Stream.fromEventListener(document.body, 'change').pipe(
    Stream.runForEach(() =>
      store.setSettings({
        mode:
          modeElement.querySelector<HTMLInputElement>('input:checked')
            ?.value === 'Hide'
            ? 'Hide'
            : 'Cover',
        blocked: pipe(
          rows,
          Array.filter((row) => row.checkbox.checked),
          Array.map((row) => row.place.id)
        ),
      })
    ),
    Effect.forkScoped
  )

  yield* SubscriptionRef.changes(store.state).pipe(
    Stream.runForEach(
      Effect.fnUntraced(function* (state) {
        const now = yield* DateTime.now
        const pause = Option.filter(state.pause, ({ until }) =>
          DateTime.isGreaterThan(until, now)
        )
        pauseElement.hidden = Option.isNone(pause)
        pauseElement.textContent = Option.match(pause, {
          onNone: () => '',
          onSome: pauseText,
        })
      })
    )
  )
})

program.pipe(Effect.scoped, Effect.provide(Store.layer), BrowserRuntime.runMain)
