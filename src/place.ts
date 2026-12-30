import { countries } from 'country-flag-icons'
import { Array, Option, Order, pipe, String } from 'effect'

export interface Place {
  /** The ISO code of a country or the name of a region. */
  readonly id: string
  readonly name: string
  /** File name in `flags/`. */
  readonly flag: string
}

// CLDR names of codes that aren't places an account can be based in
const EXCLUDED = ['EU', 'XA', 'XC', 'XO']

const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })

const allCountries: ReadonlyArray<Place> = pipe(
  countries,
  Array.filter(
    (code) => /^[A-Z]{2}$/.test(code) && !Array.contains(EXCLUDED, code)
  ),
  Array.flatMap((code) => {
    const name = names.of(code)
    return name === undefined ? [] : [{ id: code, name, flag: code }]
  })
)

/** X lets an account show its region instead of its country. */
const regions: ReadonlyArray<Place> = pipe(
  [
    'Africa',
    'Asia',
    'Australasia',
    'Caribbean',
    'Central Asia',
    'East Asia',
    'East Asia & Pacific',
    'Eastern Europe (Non-EU)',
    'Europe',
    'North Africa',
    'North America',
    'Oceania',
    'South America',
    'South Asia',
    'Southeast Asia',
    'West Asia',
  ],
  Array.map((name) => ({ id: name, name, flag: 'globe' }))
)

const byName = Order.mapInput(
  Order.make<string>((a, b) => {
    const order = a.localeCompare(b, 'en')
    if (order === 0) {
      return 0
    }
    return order < 0 ? -1 : 1
  }),
  (place: Place) => place.name
)

export const all: ReadonlyArray<Place> = pipe(
  allCountries,
  Array.appendAll(regions),
  Array.sort(byName)
)

const normalize = (name: string) =>
  pipe(
    name,
    String.normalize('NFD'),
    String.toLowerCase,
    String.replace(/\p{M}|\.|\(.*?\)/gu, ''),
    String.replaceAll('&', ' and '),
    String.replace(/[^a-z]+/g, ' '),
    String.replace(/\bst\b/g, 'saint'),
    String.replace(/\bthe\b|\bsar china\b/g, ''),
    String.replace(/ +/g, ' '),
    String.trim
  )

/** Whether the name of the place contains the text, ignoring accents. */
export const matches = (place: Place, text: string) =>
  pipe(normalize(place.name), String.includes(normalize(text)))

/** Names other than the CLDR ones, which differ between Chrome versions too. */
const ALIASES: Record<string, string> = {
  Bonaire: 'BQ',
  'Brunei Darussalam': 'BN',
  Burma: 'MM',
  'Cabo Verde': 'CV',
  Congo: 'CG',
  'Czech Republic': 'CZ',
  "Democratic People's Republic of Korea": 'KP',
  'Democratic Republic of the Congo': 'CD',
  'East Timor': 'TL',
  England: 'GB',
  'Great Britain': 'GB',
  'Holy See': 'VA',
  'Ivory Coast': 'CI',
  Korea: 'KR',
  "Lao People's Democratic Republic": 'LA',
  Macau: 'MO',
  Macedonia: 'MK',
  'Northern Ireland': 'GB',
  Palestine: 'PS',
  Pitcairn: 'PN',
  'Republic of Korea': 'KR',
  'Republic of Moldova': 'MD',
  'Republic of the Congo': 'CG',
  'Russian Federation': 'RU',
  Scotland: 'GB',
  'State of Palestine': 'PS',
  Svalbard: 'SJ',
  Swaziland: 'SZ',
  'Syrian Arab Republic': 'SY',
  Turkey: 'TR',
  Türkiye: 'TR',
  UAE: 'AE',
  UK: 'GB',
  'United Republic of Tanzania': 'TZ',
  'United States of America': 'US',
  'United States Virgin Islands': 'VI',
  USA: 'US',
  'Viet Nam': 'VN',
  Wales: 'GB',
}

const byId = new Map(Array.map(all, (place) => [place.id, place]))
const byNormalizedName = new Map([
  ...Array.map(all, (place) => [normalize(place.name), place] as const),
  ...Array.flatMap(Object.entries(ALIASES), ([name, id]) => {
    const place = byId.get(id)
    return place === undefined ? [] : [[normalize(name), place] as const]
  }),
])

/** The place X means by the text it shows as "Account based in". */
export const parse = (basedIn: string): Option.Option<Place> =>
  Option.fromUndefinedOr(byNormalizedName.get(normalize(basedIn)))
