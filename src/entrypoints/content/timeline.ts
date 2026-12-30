import { Array, HashMap, Option, pipe } from 'effect'
import { browser } from 'wxt/browser'

import * as Place from '#/place.ts'
import type * as Store from '#/store.ts'

import * as Page from './page.ts'

// Read once, since it throws after an update of the extension
const baseUrl = browser.runtime.getURL('/')
const badges = new WeakMap<Element, HTMLImageElement>()
const covers = new WeakMap<HTMLElement, HTMLElement>()
/** Keys of the covered posts the user chose to view. */
const viewed = new Set<string>()

const flagOf = (basedIn: string) => {
  const place = Place.parse(basedIn)
  const flag = document.createElement('img')
  flag.className = 'flagpost-flag'
  flag.src = `${baseUrl}flags/${Option.match(place, {
    onNone: () => 'globe',
    onSome: (known) => known.flag,
  })}.svg`
  flag.alt = basedIn
  flag.title = basedIn
  return flag
}

const renderBadge = (author: Page.Author, basedIn: Option.Option<string>) => {
  const current = badges.get(author.element)
  if (Option.isNone(basedIn)) {
    current?.remove()
    badges.delete(author.element)
    return
  }
  if (current?.isConnected && current.alt === basedIn.value) {
    return
  }
  current?.remove()
  const badge = flagOf(basedIn.value)
  author.placeBadge(badge)
  badges.set(author.element, badge)
}

const makeCover = (basedIn: string, onView: () => void) => {
  const cover = document.createElement('div')
  cover.className = 'flagpost-cover'
  cover.dataset['basedIn'] = basedIn
  // X opens the post on a click anywhere in it
  cover.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
  })
  const text = document.createElement('span')
  text.textContent = `Post from ${basedIn}`
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'View'
  button.addEventListener('click', onView)
  const flag = flagOf(basedIn)
  flag.alt = ''
  cover.append(flag, text, button)
  return cover
}

const uncover = (post: HTMLElement) => {
  covers.get(post)?.remove()
  covers.delete(post)
  delete post.dataset['flagpost']
}

const renderPost = (
  post: HTMLElement,
  key: string,
  blocked: Option.Option<string>,
  mode: Store.Settings['mode']
) => {
  const current = covers.get(post)
  const covered =
    mode === 'Cover' && !viewed.has(key) ? blocked : Option.none<string>()

  if (Option.isSome(covered)) {
    if (
      !current?.isConnected ||
      current.dataset['basedIn'] !== covered.value ||
      current.dataset['key'] !== key
    ) {
      current?.remove()
      const cover = makeCover(covered.value, () => {
        viewed.add(key)
        uncover(post)
      })
      cover.dataset['key'] = key
      post.append(cover)
      covers.set(post, cover)
    }
    post.dataset['flagpost'] = 'cover'
    return
  }

  uncover(post)
  if (mode === 'Hide' && Option.isSome(blocked)) {
    post.dataset['flagpost'] = 'hide'
  }
}

/**
 * Brings the flags and blocked posts on the page in line with the state. It
 * changes nothing where they already are, so it can run on every mutation.
 */
export const render = (state: Store.State) => {
  for (const author of Page.authors()) {
    const basedIn = pipe(
      HashMap.get(state.accounts, author.handle),
      Option.flatMap((account) => account.basedIn)
    )
    renderBadge(author, basedIn)

    if (Option.isSome(author.post)) {
      const post = author.post.value
      renderPost(
        post,
        Page.postKey(author, post),
        Option.filter(
          basedIn,
          (name) =>
            !Page.isPageOf(author.handle) &&
            Option.exists(Place.parse(name), (place) =>
              Array.contains(state.settings.blocked, place.id)
            )
        ),
        state.settings.mode
      )
    }
  }
}

/** Shows all posts again. */
export const clear = () => {
  for (const post of document.querySelectorAll<HTMLElement>(
    '[data-flagpost]'
  )) {
    uncover(post)
  }
}

/** Handles near the viewport that haven't been looked up, from the top. */
export const unknownHandles = (state: Store.State): ReadonlyArray<string> =>
  pipe(
    Page.authors(),
    Array.filter(
      (author) =>
        !HashMap.has(state.accounts, author.handle) &&
        Page.isNearViewport(author.element)
    ),
    Array.map((author) => author.handle),
    Array.dedupe
  )
