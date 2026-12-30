import { expect, it } from 'vitest'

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
  expect(Browser.x.lookups).not.toContain('bob')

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
  expect(Browser.x.lookups).toHaveLength(1)

  const popup = await Browser.openPopup()
  expect(await popup.getByRole('status').textContent()).toContain('X limits')
})
