/**
 * Pages with the structure of X's classic and rebuilt web app, reduced to what
 * the extension reads.
 */
export type App = 'classic' | 'rebuilt'

export interface Post {
  readonly id: number
  readonly handle: string
  readonly name?: string
  readonly quoted?: string
}

const classicPost = ({ id, handle, name = handle, quoted }: Post) => `
  <div data-testid="cellInnerDiv">
    <article data-testid="tweet" role="article" tabindex="0">
      <div>
        <div data-testid="User-Name">
          <div><a href="/${handle}" role="link"><div class="row">
            <div dir="ltr"><span><span>${name}</span></span></div>
          </div></a></div>
          <div class="row">
            <a href="/${handle}" role="link"><div dir="ltr"><span>@${handle}</span></div></a>
            <div dir="ltr"><span>·</span></div>
            <a href="/${handle}/status/${id}" role="link"><time>1h</time></a>
          </div>
        </div>
        <div data-testid="tweetText" lang="en">Post ${id} mentions <span>@mentioned</span></div>
        ${
          quoted === undefined
            ? ''
            : `<div role="link" tabindex="0" class="quote"><div>
                <div data-testid="User-Name">
                  <div><div class="row"><div dir="ltr"><span>${quoted}</span></div></div></div>
                  <div class="row"><div dir="ltr"><span>@${quoted}</span></div></div>
                </div>
                <div data-testid="tweetText" lang="en">Quoted by ${id}</div>
              </div></div>`
        }
      </div>
    </article>
  </div>`

const rebuiltAuthor = (handle: string, name: string) => `
  <div class="row">
    <div data-anchor-to-hovered-child class="row">
      <a href="/${handle}"><div dir="auto">${name}</div></a>
      <a href="/${handle}"><span dir="ltr">@${handle}</span></a>
    </div>
    <span>1h</span>
  </div>`

const rebuiltPost = ({ id, handle, name = handle, quoted }: Post) => `
  <li>
    <div role="link" data-href="/${handle}/status/${id}">
      <article>
        ${rebuiltAuthor(handle, name)}
        <div dir="auto" lang="en">Post ${id} mentions
          <span data-anchor-to-hovered-child><a href="/mentioned"><span dir="ltr">@mentioned</span></a></span>
        </div>
        ${
          quoted === undefined
            ? ''
            : `<div role="link" data-href="/${quoted}/status/9${id}" class="quote">
                ${rebuiltAuthor(quoted, quoted)}
                <div dir="auto" lang="en">Quoted by ${id}</div>
              </div>`
        }
      </article>
    </div>
  </li>`

const profileHeader = (app: App, handle: string) =>
  app === 'classic'
    ? `<div data-testid="UserName">
        <div><div dir="ltr"><span>${handle}</span></div></div>
        <div class="row"><div dir="ltr"><span>@${handle}</span></div></div>
      </div>`
    : `<div><h1>${handle}</h1><div class="row"><span dir="ltr">@${handle}</span></div></div>`

export const posts = (app: App, items: ReadonlyArray<Post>) =>
  items.map(app === 'classic' ? classicPost : rebuiltPost).join('')

export const page = (
  app: App,
  items: ReadonlyArray<Post>,
  profile?: string
) => `<!doctype html>
<html lang="en" ${app === 'rebuilt' ? 'data-app-version="1"' : ''}>
  <meta charset="utf-8" />
  <style>
    body { margin: 0 auto; width: 600px; font: 15px/20px system-ui; }
    ul { margin: 0; padding: 0; list-style: none; }
    article { padding: 12px; min-height: 120px; border-bottom: 1px solid #ddd; }
    a { color: inherit; text-decoration: none; }
    .row { display: flex; gap: 4px; }
    .quote { margin-top: 8px; padding: 12px; border: 1px solid #ddd; border-radius: 16px; }
  </style>
  <main>
    ${profile === undefined ? '' : profileHeader(app, profile)}
    <ul id="posts">${posts(app, items)}</ul>
  </main>
  <script>
    // X's own request, whose token the extension reads
    ${
      app === 'classic'
        ? `const request = new XMLHttpRequest()
           request.open('GET', '/i/api/graphql/id/HomeTimeline')
           request.setRequestHeader('authorization', 'Bearer page-token')
           request.send()`
        : `fetch('/i/api/graphql/id/HomeTimeline', {
             headers: { authorization: 'Bearer page-token' },
           }).catch(() => {})`
    }
  </script>
</html>`
