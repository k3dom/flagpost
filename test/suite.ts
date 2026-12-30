import { expect, it } from 'vitest'

import * as Browser from './browser.ts'
import * as Fixture from './fixture.ts'

/** What the extension does the same in both of X's apps. */
export const suite = (app: Fixture.App) => {
  it('shows a flag next to authors, quoted authors and on the profile', async () => {
    Browser.x.html = Fixture.page(
      app,
      [{ id: 1, handle: 'anna', name: '@bob', quoted: 'dara' }],
      'chloe'
    )
    const page = await Browser.openX('/chloe')

    await Browser.flag(page, 'Germany').waitFor()
    await Browser.flag(page, 'South Asia').waitFor()
    await Browser.flag(page, 'France').waitFor()
    expect(await page.getByRole('img').count()).toBe(3)
    expect(Browser.x.lookups.toSorted()).toEqual(['anna', 'chloe', 'dara'])
    // A page's own content policy could keep the image from loading
    expect(
      await Browser.flag(page, 'Germany').evaluate((image: HTMLImageElement) =>
        image.decode().then(() => image.naturalWidth)
      )
    ).toBeGreaterThan(0)
  })

  it('covers posts from a blocked country until the user views them', async () => {
    Browser.x.html = Fixture.page(app, [
      { id: 1, handle: 'anna' },
      { id: 2, handle: 'bob' },
      { id: 3, handle: 'anna' },
    ])
    const page = await Browser.openX()
    await Browser.flag(page, 'United States').waitFor()
    expect(await Browser.isVisible(page, 'Post 1')).toBe(true)

    await Browser.block('Germany')
    await page.getByText('Post from Germany').first().waitFor()
    expect(await Browser.isVisible(page, 'Post 1')).toBe(false)
    expect(await Browser.isVisible(page, 'Post 2')).toBe(true)
    expect(await Browser.isVisible(page, 'Post 3')).toBe(false)

    await page.getByRole('button', { name: 'View' }).first().click()
    expect(await Browser.isVisible(page, 'Post 1')).toBe(true)
    expect(await Browser.isVisible(page, 'Post 3')).toBe(false)
    expect(page.url()).toBe('https://x.com/home')
  })

  it('hides posts from a blocked country without leaving a gap', async () => {
    Browser.x.html = Fixture.page(app, [
      { id: 1, handle: 'anna' },
      { id: 2, handle: 'bob' },
    ])
    const page = await Browser.openX()
    await Browser.flag(page, 'Germany').waitFor()

    await Browser.block('Germany', 'Hide completely')
    await page.getByText('Post 1').waitFor({ state: 'hidden' })
    expect(await page.getByText('Post from Germany').count()).toBe(0)
    const box = await page.locator('article').nth(1).boundingBox()
    expect(box?.y).toBeLessThanOrEqual(1)

    // Posts X adds later, from an account that is known by now
    await page.evaluate(
      (added) => {
        document.querySelector('#posts')?.insertAdjacentHTML('beforeend', added)
      },
      Fixture.posts(app, [
        { id: 3, handle: 'anna' },
        { id: 4, handle: 'bob' },
      ])
    )
    await page.getByText('Post 4').waitFor()
    expect(await Browser.isVisible(page, 'Post 3')).toBe(false)
  })

  it('blocks only the quote where the quoted author is blocked', async () => {
    Browser.x.html = Fixture.page(app, [
      { id: 1, handle: 'bob', quoted: 'anna' },
    ])
    const page = await Browser.openX()
    await Browser.flag(page, 'Germany').waitFor()

    await Browser.block('Germany')
    await page.getByText('Post from Germany').waitFor()
    expect(await Browser.isVisible(page, 'Post 1')).toBe(true)
    expect(await Browser.isVisible(page, 'Quoted by 1')).toBe(false)
  })

  it('keeps the posts on the profile of a blocked account', async () => {
    Browser.x.html = Fixture.page(
      app,
      [
        { id: 1, handle: 'anna' },
        { id: 2, handle: 'chloe' },
      ],
      'anna'
    )
    await Browser.block('Germany')
    await Browser.block('France')
    const page = await Browser.openX('/anna')
    await page.getByText('Post from France').waitFor()
    expect(await Browser.isVisible(page, 'Post 1')).toBe(true)
  })
}
