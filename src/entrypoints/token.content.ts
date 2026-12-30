import { defineContentScript } from 'wxt/utils/define-content-script'

import { TOKEN_EVENT } from '#/token-event.ts'

/**
 * Reads the bearer token X's web app sends with its requests. It is the same
 * for every visitor, but X can change it.
 */
export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main: () => {
    const { fetch } = globalThis
    // oxlint-disable-next-line typescript/unbound-method -- called with the request as `this`
    const { setRequestHeader } = XMLHttpRequest.prototype

    const relay = (authorization: string | null) => {
      const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1]
      if (
        token !== undefined &&
        !document.dispatchEvent(
          new CustomEvent(TOKEN_EVENT, { detail: token, cancelable: true })
        )
      ) {
        if (window.fetch === relayingFetch) {
          window.fetch = fetch
        }
        if (XMLHttpRequest.prototype.setRequestHeader === relayingHeader) {
          XMLHttpRequest.prototype.setRequestHeader = setRequestHeader
        }
      }
    }

    const relayingFetch: typeof window.fetch = (input, init) => {
      try {
        relay(
          new Headers(
            init?.headers ?? (input instanceof Request ? input.headers : {})
          ).get('authorization')
        )
      } catch {
        // `fetch` reports invalid headers to X itself
      }
      return fetch(input, init)
    }

    function relayingHeader(this: XMLHttpRequest, name: string, value: string) {
      if (name.toLowerCase() === 'authorization') {
        relay(value)
      }
      setRequestHeader.call(this, name, value)
    }

    window.fetch = relayingFetch
    XMLHttpRequest.prototype.setRequestHeader = relayingHeader
  },
})
