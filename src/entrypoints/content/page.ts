import { Array, Option, pipe } from 'effect'

/**
 * An author X shows, with the elements around it. X serves one of two web apps
 * per account. The classic one marks its parts with `data-testid`, the rebuilt
 * one has no such marks and is read by its structure.
 */
export interface Author {
  /** Lowercase. */
  readonly handle: string
  /** The element that X renders for the author, one per place it appears in. */
  readonly element: Element
  readonly placeBadge: (badge: Element) => void
  /** The post or quote card the author wrote, none on a profile header. */
  readonly post: Option.Option<HTMLElement>
}

const HOVER_ANCHOR = '[data-anchor-to-hovered-child]'

const handleIn = (element: Element) =>
  pipe(
    Array.fromIterable(element.querySelectorAll('span')),
    Array.flatMap((span) => {
      const handle = /^\s*@(\w{1,15})\s*$/.exec(span.textContent)?.[1]
      return handle === undefined
        ? []
        : [{ span, handle: handle.toLowerCase() }]
    }),
    // A display name can look like a handle, and comes first
    Array.last
  )

const postOf = (element: Element): Option.Option<HTMLElement> => {
  let post = element.closest('article')
  if (post === null) {
    return Option.none()
  }
  for (
    let outer = post.parentElement?.closest('article');
    outer != null;
    outer = outer.parentElement?.closest('article')
  ) {
    post = outer
  }
  // In the rebuilt app a link around the whole post contains the article
  const card = element.closest<HTMLElement>('div[role="link"]')
  return Option.some(card !== null && post.contains(card) ? card : post)
}

const classicAuthors = () =>
  pipe(
    Array.fromIterable(
      document.querySelectorAll(
        'article [data-testid="User-Name"], [data-testid="UserName"]'
      )
    ),
    Array.flatMap((element): ReadonlyArray<Author> =>
      Option.match(handleIn(element), {
        onNone: () => [],
        onSome: ({ handle, span }) => [
          {
            handle,
            element,
            placeBadge: (badge) => {
              if (element.matches('[data-testid="UserName"]')) {
                ;(span.closest('div[dir]') ?? span).after(badge)
              } else {
                // The row of the display name and the verified mark
                ;(
                  element.querySelector('div[dir]')?.parentElement ?? element
                ).append(badge)
              }
            },
            post: postOf(element),
          },
        ],
      })
    )
  )

const rebuiltAuthors = () =>
  pipe(
    Array.fromIterable(
      document.querySelectorAll(
        `article ${HOVER_ANCHOR}, article [id$="-author"]`
      )
    ),
    Array.filter((element) => element.closest('[dir="auto"][lang]') === null),
    Array.flatMap((element): ReadonlyArray<Author> => {
      // Narrow windows show the author line without the anchor around it
      const block = element.closest(HOVER_ANCHOR) ?? element.parentElement
      if (block === null) {
        return []
      }
      return Option.match(handleIn(block), {
        onNone: () => [],
        onSome: ({ handle }) => [
          {
            handle,
            element: block,
            // Inside the block it would open X's hover card
            placeBadge: (badge) => {
              block.after(badge)
            },
            post: postOf(block),
          },
        ],
      })
    }),
    // Other people a post names, such as whom it replies to, come later
    Array.dedupeWith(
      (a, b) => Option.getOrNull(a.post) === Option.getOrNull(b.post)
    )
  )

const rebuiltProfile = (): ReadonlyArray<Author> => {
  const heading = document.querySelector('main h1')
  if (heading === null || heading.closest('article, [role="dialog"]')) {
    return []
  }
  let element = heading.parentElement
  for (
    let depth = 0;
    element !== null && element.tagName !== 'MAIN' && depth < 4;
    depth++
  ) {
    const found = handleIn(element)
    if (Option.isSome(found)) {
      const { handle, span } = found.value
      return span.closest('a') === null
        ? [
            {
              handle,
              element,
              placeBadge: (badge) => {
                span.after(badge)
              },
              post: Option.none(),
            },
          ]
        : []
    }
    element = element.parentElement
  }
  return []
}

export const authors = (): ReadonlyArray<Author> =>
  document.documentElement.hasAttribute('data-app-version')
    ? [...rebuiltProfile(), ...rebuiltAuthors()]
    : classicAuthors()

/** Identifies a post across the elements X renders for it over time. */
export const postKey = (author: Author, post: HTMLElement) => {
  const article = post.closest('article') ?? post
  const link =
    article.closest('[data-href*="/status/"]')?.getAttribute('data-href') ??
    article.querySelector('a[href*="/status/"]')?.getAttribute('href') ??
    ''
  return `${link} ${author.handle}`
}

/** Whether the page is the profile of the account or one of its posts. */
export const isPageOf = (handle: string) =>
  /^\/(\w+)/.exec(window.location.pathname)?.[1]?.toLowerCase() === handle

/** Whether the element is on screen or about to be scrolled there. */
export const isNearViewport = (element: Element) => {
  const { top, bottom } = element.getBoundingClientRect()
  return bottom > 0 && top < window.innerHeight * 2
}
