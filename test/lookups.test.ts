import { assert, expect, it } from '@effect/vitest'

import * as Browser from './browser.ts'
import * as Fixture from './fixture.ts'

it('looks up each account once, and only near the viewport', async () => {
  Browser.x.html = Fixture.page('classic', [
    { id: 1, handle: 'anna' },
    { id: 2, handle: 'anna' },
    ...Array.from({ length: 30 }, (_, index) => ({
      id: index + 3,
      handle: `user${index}`,
    })),
    { id: 99, handle: 'bob' },
  ])
  const page = await Browser.openX()
  await Browser.flag(page, 'Germany').first().waitFor()
  await page.waitForTimeout(5000)
  assert.notInclude(Browser.x.lookups, 'bob')

  await page.getByText('Post 99').scrollIntoViewIfNeeded()
  await Browser.flag(page, 'United States').waitFor()

  await page.reload()
  await Browser.flag(page, 'Germany').first().waitFor()
  expect(Browser.x.lookups.filter((handle) => handle === 'anna')).toHaveLength(
    1
  )
})

it('stops looking up accounts while X limits it, and says so', async () => {
  Browser.x.html = Fixture.page('classic', [{ id: 1, handle: 'anna' }])
  Browser.x.isRateLimited = true
  const page = await Browser.openX()
  await expect.poll(() => Browser.x.lookups.length).toBe(1)
  await page.waitForTimeout(3000)
  assert.lengthOf(Browser.x.lookups, 1)

  const popup = await Browser.openPopup()
  assert.include(await popup.getByRole('status').textContent(), 'X limits')
})

it('shows covered posts again once the extension is reloaded', async () => {
  Browser.x.html = Fixture.page('classic', [{ id: 1, handle: 'anna' }])
  const page = await Browser.openX()
  await Browser.flag(page, 'Germany').waitFor()
  await Browser.block('Germany')
  await page.getByText('Post 1').waitFor({ state: 'hidden' })

  const popup = await Browser.openPopup()
  await popup.evaluate('chrome.runtime.reload()')
  await page.getByText('Post 1').waitFor()
  assert.strictEqual(await page.getByText('Post from Germany').count(), 0)
})
