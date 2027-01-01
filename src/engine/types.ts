// Shared types and allowed values. Pure: used by the app, the server part and the tests
export const TRIP_TYPES = ['beach', 'city', 'ski', 'cabin', 'camping', 'tournament', 'family'] as const
export type TripType = (typeof TRIP_TYPES)[number]
export const AGE_GROUPS = ['adult', 'child', 'baby'] as const
export type AgeGroup = (typeof AGE_GROUPS)[number]
export const CLIMATES = ['warm', 'mild', 'cold'] as const
export type Climate = (typeof CLIMATES)[number]
/** In display order */
export const CATEGORIES = [
  'clothes', 'outerwear', 'shoes', 'toiletries', 'health', 'documents', 'electronics',
  'baby', 'sleep', 'gear', 'food', 'fun', 'other',
] as const
export type Category = (typeof CATEGORIES)[number]

/** 'before' = «You brought this before» */
export type Place = 'list' | 'before' | 'maybe'

export interface TripInput {
  type: TripType
  /** The family's own kind of trip (its id). Learning is per kind; the plain rules follow type */
  kind?: string | null
  /** End date minus start date; 0 = day trip */
  nights: number
  climate: Climate
  flying: boolean
  driving: boolean
  swimming: boolean
  laundry: boolean
  abroad: boolean
  /** Who is coming */
  people: { id: string; ageGroup: AgeGroup }[]
}

export interface PastItem {
  key: string
  personId: string | null
  name: string
  category: Category
  qty: number
  ruleQty: number | null
  state: 'list' | 'maybe' | 'removed'
  review: 'not_used' | 'missed' | null
}
/** Only trips that count (docs/build.md 3.4) */
export interface PastTrip {
  id: string
  type: TripType
  kind?: string | null
  endDate: string
  items: PastItem[]
}

export interface Pref {
  key: string
  personId: string | null
  pref: 'always' | 'never'
  name: string
  category: Category
}

/** The family's own answer for one kind of trip */
export interface KindItem {
  key: string
  /** null = shared, '*' = each person, else a person's id */
  who: string | null
  pref: 'always' | 'never'
  name: string
  category: Category
  /** How many, until a trip has shown how many are really brought */
  qty?: number
}

/** Why an item is suggested. The learned kinds are made by phase 2 */
export type Reason =
  | { kind: 'rule' }
  | { kind: 'brought'; times: number }
  | { kind: 'broughtOnce' }
  | { kind: 'related'; type: TripType }
  | { kind: 'everywhere' }
  | { kind: 'missed' }
  | { kind: 'removed' }
  | { kind: 'removedTwice' }
  | { kind: 'always' }
  | { kind: 'own' }

export interface Suggestion {
  key: string
  name: string
  category: Category
  personId: string | null
  qty: number
  ruleQty: number | null
  place: Place
  origin: 'rule' | 'learned'
  reason: Reason
}

export interface Rule {
  types?: TripType[]
  climate?: Climate[]
  flying?: boolean
  driving?: boolean
  swimming?: boolean
  abroad?: boolean
  minNights?: number
  /** Default 'list' */
  level?: 'list' | 'maybe'
}
export interface Qty {
  n: number
  per: 'trip' | 'night' | 'day' | 'traveller'
  plus?: number
  max?: number
}
export interface StarterItem {
  /** kebab-case. Never rename or reuse a key: past trips point at it */
  key: string
  name: string
  category: Category
  scope: 'person' | 'shared'
  /** Person items only; default all three */
  for?: AgeGroup[]
  /** Shared items only: include only when someone of this age group is coming */
  needs?: AgeGroup
  /** Included when any rule matches; {} = always */
  rules: Rule[]
  qty?: Qty
  /** false = a washing machine does not reduce the number (nappies) */
  wash?: false
  aliases?: string[]
}
