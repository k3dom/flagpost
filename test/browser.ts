import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { chromium, type BrowserContext, type Page } from 'playwright-core'
import { afterEach, beforeEach } from 'vitest'

const extension = path.resolve(import.meta.dirname, '../.output/test')

/** Where the accounts of the fake X are based. */
const ACCOUNTS: Readonly<Record<string, string>> = {
  anna: 'Germany',
  bob: 'United States',
  chloe: 'France',
  dara: 'South Asia',
}

/** The fake X that the browser of a test sees, reset before each test. */
export const x = {
  html: '',
  isRateLimited: false,
  /** Handles the extension looked up, in order. */
  lookups: [] as Array<string>,
}

let profile: string
let context: BrowserContext

beforeEach(async () => {
  x.html = ''
  x.isRateLimited = false
  x.lookups = []
  profile = await mkdtemp(path.join(tmpdir(), 'flagpost-'))
  const executablePath = process.env['CHROMIUM_PATH']
  context = await chromium.launchPersistentContext(profile, {
    headless: true,
    ...(executablePath === undefined ? {} : { executablePath }),
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  })
  context.setDefaultTimeout(8000)
  await context.addCookies([
    { name: 'ct0', value: 'token', domain: 'x.com', path: '/', secure: true },
  ])
  await context.route(/^https?:/, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (
      url.pathname.endsWith('/AboutAccountQuery') &&
      request.headers()['authorization'] === 'Bearer page-token'
    ) {
      const { screenName } = JSON.parse(
        url.searchParams.get('variables') ?? '{}'
      ) as { screenName: string }
      x.lookups.push(screenName)
      const about_profile = { account_based_in: ACCOUNTS[screenName] ?? null }
      await route.fulfill(
        x.isRateLimited
          ? { status: 429 }
          : {
              json: {
                data: {
                  user_result_by_screen_name: { result: { about_profile } },
                },
              },
            }
      )
    } else if (url.hostname === 'x.com' && request.isNavigationRequest()) {
      await route.fulfill({
        contentType: 'text/html',
        headers: {
          'content-security-policy':
            "default-src 'self'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
        },
        body: x.html,
      })
    } else {
      await route.abort()
    }
  })
})

afterEach(async () => {
  await context.close()
  await rm(profile, { recursive: true, force: true })
})

export const openX = async (pathname = '/home') => {
  const page = await context.newPage()
  await page.goto(`https://x.com${pathname}`)
  return page
}

export const openPopup = async () => {
  const page = await context.newPage()
  await page.goto('chrome://extensions')
  const id = await page.locator('extensions-item').first().getAttribute('id')
  await page.goto(`chrome-extension://${id}/popup.html`)
  return page
}

export const block = async (country: string, mode?: string) => {
  const popup = await openPopup()
  if (mode !== undefined) {
    await popup.getByRole('radio', { name: mode }).check()
  }
  await popup.getByRole('searchbox').fill(country)
  await popup.getByRole('checkbox', { name: country, exact: true }).check()
}

export const flag = (page: Page, country: string) =>
  page.getByRole('img', { name: country, exact: true })

export const isVisible = (page: Page, text: string) =>
  page.getByText(text).isVisible()
