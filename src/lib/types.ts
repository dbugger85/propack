// The rows as the server sends them. Shared by the app and functions/
import type { AgeGroup, Category, Climate, TripType } from '../engine/types.ts'

export interface Person {
  id: string
  name: string
  age_group: AgeGroup
  email: string | null
  sort: number
}
export interface SavedPref {
  pref: 'always' | 'never'
  name: string
  category: Category
}
export interface Household {
  id: string
  name: string
  /** «item key|person id» (no id for shared) → the family's own choice */
  prefs: Record<string, SavedPref>
  /** The family link, when one works now */
  invite: { code: string; expiresAt: string } | null
}
export interface InvitePreview {
  /** Names of those who can log in */
  invitedBy: string[]
  /** People without a login: the one joining picks themselves */
  candidates: { id: string; name: string }[]
  /** The caller is already in this family */
  member: boolean
}
/** Rounded to about 1 km, only for the weather forecast */
export interface Place {
  lat: number
  lon: number
}
export interface TripSettings {
  climate: Climate
  flying: boolean
  driving: boolean
  swimming: boolean
  laundry: boolean
  abroad: boolean
  destination: string
  /** Set when the destination was picked from the search. Missing on older trips */
  place?: Place | null
}
export interface Trip {
  id: string
  name: string
  trip_type: TripType
  start_date: string
  end_date: string
  settings: TripSettings
  /** Ids of the people coming. May hold ids of people since deleted: ignore those */
  people: string[]
  imported: 0 | 1
  reviewed_at: string | null
}
export interface TripSummary extends Trip {
  total: number
  packed: number
}
/** The fields a phone may change on an item. Everything else is fixed when it is made */
export interface ItemFields {
  person_id: string | null
  packer_id: string | null
  name: string
  category: Category
  qty: number
  packed: 0 | 1
  state: 'list' | 'maybe' | 'removed'
  review: 'not_used' | 'missed' | null
}
export interface ItemRow extends ItemFields {
  id: string
  item_key: string
  rule_qty: number | null
  suggested: 'list' | 'before' | 'maybe' | null
  origin: 'rule' | 'learned' | 'manual' | 'import' | 'review'
  /** JSON of Reason */
  reason: string | null
}
/** What learning needs from a past trip */
export interface HistoryTrip {
  id: string
  trip_type: TripType
  end_date: string
  imported: 0 | 1
  items: Pick<ItemRow, 'item_key' | 'person_id' | 'name' | 'category' | 'qty' | 'rule_qty' | 'state' | 'review' | 'packed'>[]
}
export type Op =
  | { opId: string; tripId: string; kind: 'insert'; row: ItemRow }
  | { opId: string; tripId: string; kind: 'patch'; id: string; set: Partial<ItemFields> }

export type Me =
  | { email: string; me: string; household: Household; people: Person[]; mayInviteFriends?: boolean }
  | { email: string; household: null }
export interface TripData {
  rev: number
  trip: Trip
  items: ItemRow[]
}
export interface OpsResult {
  rev: number
  items: ItemRow[]
  rejected: string[]
  missing: string[]
}
