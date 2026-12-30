import { assert, it } from '@effect/vitest'

import * as Browser from './browser.ts'
import * as Fixture from './fixture.ts'

/** What the extension does the same in both of X's apps. */
export const run = (app: Fixture.App) => {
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
    assert.strictEqual(await page.getByRole('img').count(), 3)
    assert.deepStrictEqual(Browser.x.lookups.toSorted(), [
      'anna',
      'chloe',
      'dara',
    ])
    // A page's own content policy could keep the image from loading
    assert.isAbove(
      await Browser.flag(page, 'Germany').evaluate((image: HTMLImageElement) =>
        image.decode().then(() => image.naturalWidth)
      ),
      0
    )
  })

  it('covers posts from a blocked country until the user views them', async () => {
    Browser.x.html = Fixture.page(app, [
      { id: 1, handle: 'anna' },
      { id: 2, handle: 'bob' },
      { id: 3, handle: 'anna' },
    ])
    const page = await Browser.openX()
    await Browser.flag(page, 'United States').waitFor()
    assert.isTrue(await Browser.isVisible(page, 'Post 1'))

    await Browser.block('Germany')
    await page.getByText('Post from Germany').first().waitFor()
    assert.isFalse(await Browser.isVisible(page, 'Post 1'))
    assert.isTrue(await Browser.isVisible(page, 'Post 2'))
    assert.isFalse(await Browser.isVisible(page, 'Post 3'))

    await page.getByRole('button', { name: 'View' }).first().click()
    assert.isTrue(await Browser.isVisible(page, 'Post 1'))
    assert.isFalse(await Browser.isVisible(page, 'Post 3'))
    assert.strictEqual(page.url(), 'https://x.com/home')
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
    assert.strictEqual(await page.getByText('Post from Germany').count(), 0)
    const box = await page.locator('article').nth(1).boundingBox()
    assert.isAtMost(box?.y ?? Infinity, 1)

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
    assert.isFalse(await Browser.isVisible(page, 'Post 3'))
  })

  it('blocks only the quote where the quoted author is blocked', async () => {
    Browser.x.html = Fixture.page(app, [
      { id: 1, handle: 'bob', quoted: 'anna' },
    ])
    const page = await Browser.openX()
    await Browser.flag(page, 'Germany').waitFor()

    await Browser.block('Germany')
    await page.getByText('Post from Germany').waitFor()
    assert.isTrue(await Browser.isVisible(page, 'Post 1'))
    assert.isFalse(await Browser.isVisible(page, 'Quoted by 1'))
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
    assert.isTrue(await Browser.isVisible(page, 'Post 1'))
  })
}
