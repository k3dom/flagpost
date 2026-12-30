import { describe, it } from '@effect/vitest'
import { assertNone, assertSome, strictEqual } from '@effect/vitest/utils'
import { Option } from 'effect'

import * as Place from '#/place.ts'

describe('parse', () => {
  it.each([
    ['Germany', 'DE'],
    ['United States', 'US'],
    ['Korea', 'KR'],
    ['Viet Nam', 'VN'],
    ['Russian Federation', 'RU'],
    ['Turkey', 'TR'],
    ['Türkiye', 'TR'],
    ['Czech Republic', 'CZ'],
    ['Czechia', 'CZ'],
    ['Hong Kong', 'HK'],
    ['Macao', 'MO'],
    ['Myanmar', 'MM'],
    ['The Bahamas', 'BS'],
    ["Cote d'Ivoire", 'CI'],
    ['Bosnia and Herzegovina', 'BA'],
    ['Saint Vincent and the Grenadines', 'VC'],
    ['Sao Tome and Principe', 'ST'],
    ['Democratic Republic of the Congo', 'CD'],
    ['Congo', 'CG'],
    ['Iran (Islamic Republic of)', 'IR'],
    ['US Virgin Islands', 'VI'],
    ['Palestine', 'PS'],
    ['Niger', 'NE'],
    ['Nigeria', 'NG'],
    ['South Asia', 'South Asia'],
    ['East Asia & Pacific', 'East Asia & Pacific'],
    ['Eastern Europe (Non-EU)', 'Eastern Europe (Non-EU)'],
  ])('reads %s as %s', (name, id) => {
    assertSome(
      Option.map(Place.parse(name), (place) => place.id),
      id
    )
  })

  it('knows no place for other text', () => {
    assertNone(Place.parse('Atlantis'))
  })
})

describe('matches', () => {
  it('finds places by a part of the name, ignoring case and accents', () => {
    const turkey = Place.all.find((place) => place.id === 'TR')
    strictEqual(turkey !== undefined && Place.matches(turkey, 'TURK'), true)
    strictEqual(turkey !== undefined && Place.matches(turkey, 'greece'), false)
  })
})
