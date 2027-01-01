// All SQL about a family's data. RULE: every function takes householdId first and uses it in the
// «where» (or a trip id already checked with tripRev). Nothing here reads or changes a family's
// data without it: that is the whole access check (docs/build.md 2.3)
import type { AgeGroup } from '../../src/engine/types.ts'
import type { HistoryTrip, Household, ItemFields, ItemRow, Person, SavedPref, Trip, TripSummary } from '../../src/lib/types.ts'
import { ApiError } from './http.ts'

type DB = D1Database
const ITEM_COLS =
  'id, person_id, packer_id, item_key, name, category, qty, rule_qty, packed, state, suggested, origin, reason, review'
const TRIP_COLS = 't.id, t.name, t.trip_type, t.kind, t.start_date, t.end_date, t.settings, t.people, t.imported, t.reviewed_at'

const isUnique = (e: unknown) => /UNIQUE constraint failed/i.test(String((e as Error)?.message ?? e))
type TripRow = Omit<Trip, 'settings' | 'people'> & { settings: string; people: string }
const toTrip = <T extends TripRow>(r: T) => ({ ...r, settings: JSON.parse(r.settings), people: JSON.parse(r.people) })

// ---------- family

export async function household(db: DB, householdId: string): Promise<{ household: Household; people: Person[] }> {
  const [h, p] = await db.batch([
    db.prepare('select id, name, prefs, kinds, invite_code, invite_expires_at from households where id = ?').bind(householdId),
    db.prepare('select id, name, age_group, email, sort from people where household_id = ? order by sort, created_at').bind(householdId),
  ])
  const row = h.results[0] as { id: string; name: string; prefs: string; kinds: string; invite_code: string | null; invite_expires_at: string | null }
  const live = row.invite_code && row.invite_expires_at && row.invite_expires_at > new Date().toISOString()
  return {
    household: {
      id: row.id, name: row.name, prefs: JSON.parse(row.prefs), kinds: JSON.parse(row.kinds),
      invite: live ? { code: row.invite_code!, expiresAt: row.invite_expires_at! } : null,
    },
    people: p.results as Person[],
  }
}

/** Makes a family with its first person, who can log in with the email. One family per email (unique) */
export async function createHousehold(
  db: DB,
  householdId: string,
  v: { name: string; personId: string; myName: string; email: string },
  now: string,
  /** Hash of the friend link they came with. It is used up in the same transaction */
  friend: string | null,
  /** May start a family without a link too */
  free: boolean,
): Promise<'ok' | 'no-invite'> {
  try {
    const r = await db.batch([
      db
        .prepare(
          `insert into households (id, name, created_at) select ?1, ?2, ?3
           where ?5 or exists (select 1 from friend_invites where code_hash = ?4 and expires_at > ?3)`,
        )
        .bind(householdId, v.name, now, friend, free ? 1 : 0),
      db
        .prepare(
          `insert into people (id, household_id, name, age_group, email, sort, created_at)
           select ?1, id, ?3, 'adult', ?4, 0, ?5 from households where id = ?2`,
        )
        .bind(v.personId, householdId, v.myName, v.email, now),
      db.prepare('delete from friend_invites where code_hash = ?').bind(friend),
    ])
    return r[0].meta.changes ? 'ok' : 'no-invite'
  } catch (e) {
    if (isUnique(e)) throw new ApiError(409, 'ALREADY_IN_FAMILY')
    throw e
  }
}
export async function renameHousehold(db: DB, householdId: string, name: string) {
  await db.prepare('update households set name = ? where id = ?').bind(name, householdId).run()
}
/** Everything, including the logins of everyone in the family. Login codes stay for their day (only a hash of the
 *  address is in them): the email limits count them */
export async function deleteHousehold(db: DB, householdId: string) {
  const emails = '(select email from people where household_id = ? and email is not null)'
  await db.batch([
    db.prepare(`delete from sessions where email in ${emails}`).bind(householdId),
    db.prepare('delete from households where id = ?').bind(householdId),
  ])
}

/** One «always» or «never», or null to take it away. One statement, so two phones cannot overwrite each other */
export async function setPref(db: DB, householdId: string, key: string, pref: SavedPref | null): Promise<boolean> {
  // json_patch: a null value removes the key. The size limit keeps the row small
  const r = await db
    .prepare('update households set prefs = json_patch(prefs, ?1) where id = ?2 and (?3 or length(prefs) < 100000)')
    .bind(JSON.stringify({ [key]: pref }), householdId, pref === null ? 1 : 0)
    .run()
  return r.meta.changes > 0
}

/** Changes one kind of trip, in one statement like setPref. An own kind that is not there (another phone deleted it)
 *  is made only when the change is a whole one. false = refused */
export async function setKind(db: DB, householdId: string, id: string, set: object | null, whole: boolean): Promise<boolean> {
  const r = await db
    .prepare(
      `update households set kinds = json_patch(kinds, ?1)
       where id = ?2 and (?3 or (length(kinds) + length(?1) < 150000 and (?4 or json_type(kinds, ?5) is not null)))`,
    )
    .bind(JSON.stringify({ [id]: set }), householdId, set === null ? 1 : 0, whole ? 1 : 0, `$."${id}"`)
    .run()
  return r.meta.changes > 0
}

// ---------- people

export async function peopleIds(db: DB, householdId: string): Promise<Set<string>> {
  const r = await db.prepare('select id from people where household_id = ?').bind(householdId).all<{ id: string }>()
  return new Set(r.results.map((p) => p.id))
}
export async function addPerson(
  db: DB,
  householdId: string,
  p: { id: string; name: string; age_group: AgeGroup },
  now: string,
) {
  // «or ignore»: sending the same new person twice is harmless. At most 30 in a family
  await db
    .prepare(
      `insert or ignore into people (id, household_id, name, age_group, sort, created_at)
       select ?1, ?2, ?3, ?4, (select coalesce(max(sort), 0) + 1 from people where household_id = ?2), ?5
       where (select count(*) from people where household_id = ?2) < 30`,
    )
    .bind(p.id, householdId, p.name, p.age_group, now)
    .run()
}
export async function updatePerson(
  db: DB,
  householdId: string,
  personId: string,
  set: { name?: string; age_group?: AgeGroup; sort?: number },
): Promise<boolean> {
  const cols = Object.keys(set) as (keyof typeof set)[]
  const r = await db
    .prepare(`update people set ${cols.map((c) => `${c} = ?`).join(', ')} where id = ? and household_id = ?`)
    .bind(...cols.map((c) => set[c]!), personId, householdId)
    .run()
  return r.meta.changes > 0
}
export async function deletePerson(db: DB, householdId: string, personId: string): Promise<'ok' | 'missing' | 'login'> {
  const p = await db
    .prepare('select email from people where id = ? and household_id = ?')
    .bind(personId, householdId)
    .first<{ email: string | null }>()
  if (!p) return 'missing'
  if (p.email) return 'login'
  await db.batch([
    db
      .prepare(
        'update trips set rev = rev + 1 where household_id = ?1 and id in (select trip_id from items where person_id = ?2 or packer_id = ?2)',
      )
      .bind(householdId, personId),
    db.prepare('delete from people where id = ? and household_id = ? and email is null').bind(personId, householdId),
  ])
  return 'ok'
}

/** Takes the login away from a person, ends their sessions and stops the family link, which they have seen.
 *  The last login stays */
export async function removeMember(db: DB, householdId: string, personId: string): Promise<'ok' | 'missing' | 'last'> {
  const p = await db
    .prepare('select email from people where id = ? and household_id = ? and email is not null')
    .bind(personId, householdId)
    .first<{ email: string }>()
  if (!p) return 'missing'
  // The count is checked again inside every statement: two removals at once cannot empty the family
  const notLast = '(select count(*) from people where household_id = ?2 and email is not null) > 1'
  const r = await db.batch([
    db.prepare(`delete from sessions where email = ?1 and ${notLast}`).bind(p.email, householdId),
    db.prepare(`update households set invite_code = null, invite_expires_at = null where id = ?1 and ${notLast}`).bind(householdId, householdId),
    db.prepare(`update people set email = null where email = ?1 and household_id = ?2 and ${notLast}`).bind(p.email, householdId),
  ])
  return r[2].meta.changes ? 'ok' : 'last'
}

// ---------- the family link

/** A new link; any older one stops working. null = no link */
export async function setInvite(db: DB, householdId: string, invite: { code: string; expiresAt: string } | null) {
  await db
    .prepare('update households set invite_code = ?, invite_expires_at = ? where id = ?')
    .bind(invite?.code ?? null, invite?.expiresAt ?? null, householdId)
    .run()
}
/** The one lookup that is not by family id: the secret code is what gives access */
export async function householdByInvite(db: DB, code: string, now: string): Promise<string> {
  const h = await db
    .prepare('select id, invite_expires_at as until from households where invite_code = ?')
    .bind(code)
    .first<{ id: string; until: string }>()
  if (!h) throw new ApiError(404, 'INVITE_UNKNOWN')
  if (h.until <= now) throw new ApiError(410, 'INVITE_EXPIRED')
  return h.id
}
/**
 * Puts the email on a person in this family (personId), or on a new adult (name).
 * ownHouseholdId: a family the caller already has. It is given up only when nobody else can log in to it
 * and it has no trips (made by mistake, before opening the link)
 */
export async function joinHousehold(
  db: DB,
  householdId: string,
  v: { email: string; ownHouseholdId: string | null; newId: string; personId?: string; name?: string },
  now: string,
) {
  const batch: D1PreparedStatement[] = []
  const free = 'select 1 from people where id = ? and household_id = ? and email is null'
  if (v.personId && !(await db.prepare(free).bind(v.personId, householdId).first())) throw new ApiError(409, 'PERSON_TAKEN')
  if (v.ownHouseholdId)
    batch.push(
      db
        .prepare(
          `delete from households where id = ?1 and id <> ?2 and not exists (select 1 from trips where household_id = ?1)
           and (select count(*) from people where household_id = ?1 and email is not null) = 1
           ${v.personId ? 'and exists (select 1 from people where id = ?3 and household_id = ?2 and email is null)' : ''}`,
        )
        .bind(...[v.ownHouseholdId, householdId, ...(v.personId ? [v.personId] : [])]),
    )
  batch.push(
    v.personId
      ? db.prepare('update people set email = ? where id = ? and household_id = ? and email is null').bind(v.email, v.personId, householdId)
      : db
          .prepare(
            `insert into people (id, household_id, name, age_group, email, sort, created_at)
             select ?1, ?2, ?3, 'adult', ?4, (select coalesce(max(sort), 0) + 1 from people where household_id = ?2), ?5`,
          )
          .bind(v.newId, householdId, v.name!, v.email, now),
  )
  try {
    const r = await db.batch(batch)
    if (!r.at(-1)!.meta.changes) throw new ApiError(409, 'PERSON_TAKEN')
  } catch (e) {
    // The email still sits in another family: one family per email. Nothing was changed
    if (isUnique(e)) throw new ApiError(409, 'ALREADY_IN_FAMILY')
    throw e
  }
}

// ---------- trips

export async function trips(db: DB, householdId: string): Promise<TripSummary[]> {
  const r = await db
    .prepare(
      `select ${TRIP_COLS}, coalesce(sum(i.state = 'list' and i.origin <> 'review'), 0) as total,
              coalesce(sum(i.state = 'list' and i.origin <> 'review' and i.packed = 1), 0) as packed
       from trips t left join items i on i.trip_id = t.id
       where t.household_id = ? group by t.id order by t.start_date, t.created_at`,
    )
    .bind(householdId)
    .all<TripRow & { total: number; packed: number }>()
  return r.results.map(toTrip)
}

/** Finished trips and pasted lists, newest first, for learning. `before`: the day after today. Untouched
 *  «Maybe» items teach nothing and are left out, except those offered as «You brought this before» */
export async function history(db: DB, householdId: string, before: string): Promise<HistoryTrip[]> {
  const pick = `select id, trip_type, kind, end_date, imported from trips
    where household_id = ?1 and (imported = 1 or end_date < ?2) order by end_date desc, id desc limit 60`
  const [t, i] = await db.batch([
    db.prepare(pick).bind(householdId, before),
    db
      .prepare(
        `select trip_id, item_key, person_id, name, category, qty, rule_qty, state, review, packed from items
         where trip_id in (select id from (${pick})) and (state <> 'maybe' or suggested = 'before' or review is not null)
         order by created_at, rowid`,
      )
      .bind(householdId, before),
  ])
  const trips = new Map((t.results as Omit<HistoryTrip, 'items'>[]).map((r) => [r.id, { ...r, items: [] as HistoryTrip['items'] }]))
  for (const { trip_id, ...row } of i.results as (HistoryTrip['items'][number] & { trip_id: string })[]) trips.get(trip_id)?.items.push(row)
  return [...trips.values()]
}

/** The access check for everything about one trip: null when it is not this family's */
export async function tripRev(db: DB, householdId: string, tripId: string): Promise<number | null> {
  const r = await db
    .prepare('select rev from trips where id = ? and household_id = ?')
    .bind(tripId, householdId)
    .first<{ rev: number }>()
  return r ? r.rev : null
}
export async function tripWithItems(db: DB, householdId: string, tripId: string) {
  const [t, i] = await db.batch([
    db.prepare(`select ${TRIP_COLS}, t.rev from trips t where t.id = ? and t.household_id = ?`).bind(tripId, householdId),
    db
      .prepare(
        `select ${ITEM_COLS} from items where trip_id = (select id from trips where id = ? and household_id = ?)
         order by created_at, rowid`,
      )
      .bind(tripId, householdId),
  ])
  const row = t.results[0] as (TripRow & { rev: number }) | undefined
  if (!row) return null
  const { rev, ...rest } = row
  return { rev, trip: toTrip(rest) as Trip, items: i.results as unknown as ItemRow[] }
}

// ---------- «Invite a friend»: links for starting a separate family

/** false = too many unused links already */
export async function addFriendInvite(db: DB, householdId: string, hash: string, now: string, expiresAt: string, max: number): Promise<boolean> {
  const r = await db.batch([
    db.prepare('delete from friend_invites where household_id = ? and expires_at <= ?').bind(householdId, now),
    db
      .prepare(
        `insert into friend_invites (code_hash, household_id, created_at, expires_at) select ?1, ?2, ?3, ?4
         where (select count(*) from friend_invites where household_id = ?2) < ?5`,
      )
      .bind(hash, householdId, now, expiresAt, max),
  ])
  return r[1].meta.changes > 0
}
export async function friendInvites(db: DB, householdId: string, now: string): Promise<number> {
  const r = await db.prepare('select count(*) as n from friend_invites where household_id = ? and expires_at > ?').bind(householdId, now).first<{ n: number }>()
  return r!.n
}
export async function stopFriendInvites(db: DB, householdId: string) {
  await db.prepare('delete from friend_invites where household_id = ?').bind(householdId).run()
}
/** By the secret code, not by family: holding the link is what gives the right */
export async function friendInviteWorks(db: DB, hash: string, now: string): Promise<boolean> {
  return !!(await db.prepare('select 1 from friend_invites where code_hash = ? and expires_at > ?').bind(hash, now).first())
}

/** How many trips the family has, and how many items one trip has: for the limits */
export async function counts(db: DB, householdId: string, tripId: string): Promise<{ trips: number; items: number }> {
  const r = await db
    .prepare(
      `select (select count(*) from trips where household_id = ?1) as trips,
              (select count(*) from items where trip_id = (select id from trips where id = ?2 and household_id = ?1)) as items`,
    )
    .bind(householdId, tripId)
    .first<{ trips: number; items: number }>()
  return r!
}
/** Has someone in a family this address? Only for deciding whether a login code may be sent */
export async function isMember(db: DB, email: string): Promise<boolean> {
  return !!(await db.prepare('select 1 from people where email = ?').bind(email).first())
}

/** The trip and all its items in one transaction, so nothing is ever half-made */
export async function createTrip(db: DB, householdId: string, t: Trip, items: ItemRow[], now: string) {
  const cols = ITEM_COLS.split(', ')
  try {
    await db.batch([
      db
        .prepare(
          `insert into trips (id, household_id, name, trip_type, kind, start_date, end_date, settings, people, imported, created_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(t.id, householdId, t.name, t.trip_type, t.kind ?? null, t.start_date, t.end_date, JSON.stringify(t.settings), JSON.stringify(t.people), t.imported, now),
      db
        .prepare(
          `insert into items (trip_id, created_at, ${ITEM_COLS})
           select ?1, ?2, ${cols.map((c) => `json_extract(value, '$.${c}')`).join(', ')} from json_each(?3)`,
        )
        .bind(t.id, now, JSON.stringify(items)),
    ])
  } catch (e) {
    if (isUnique(e)) throw new ApiError(409, 'ID_TAKEN')
    throw e
  }
}
export async function updateTrip(
  db: DB,
  householdId: string,
  tripId: string,
  set: Partial<Pick<Trip, 'name' | 'start_date' | 'end_date' | 'settings' | 'people'>> & { reviewed_at?: string },
) {
  const cols = Object.keys(set) as (keyof typeof set)[]
  const values = cols.map((c) => (c === 'settings' || c === 'people' ? JSON.stringify(set[c]) : (set[c] as string)))
  const batch = [
    db
      .prepare(`update trips set rev = rev + 1${cols.map((c) => `, ${c} = ?`).join('')} where id = ? and household_id = ?`)
      .bind(...values, tripId, householdId),
  ]
  // People taken off the trip: their items go too
  if (set.people)
    batch.push(
      db
        .prepare(
          `delete from items where trip_id = (select id from trips where id = ?1 and household_id = ?2)
           and person_id is not null and person_id not in (select value from json_each(?3))`,
        )
        .bind(tripId, householdId, JSON.stringify(set.people)),
    )
  await db.batch(batch)
}
export async function deleteTrip(db: DB, householdId: string, tripId: string): Promise<boolean> {
  const r = await db.prepare('delete from trips where id = ? and household_id = ?').bind(tripId, householdId).run()
  return r.meta.changes > 0
}

// ---------- items

export type CheckedOp =
  | { opId: string; kind: 'insert'; row: ItemRow }
  | { opId: string; kind: 'patch'; id: string; set: Partial<ItemFields> }

/** Applies the ops in order, in one transaction. Sending the same ops twice is harmless: they set values */
export async function applyOps(db: DB, householdId: string, tripId: string, ops: CheckedOp[], now: string) {
  // Every statement repeats the family check, so this is safe even if a caller forgets tripRev
  const mine = '(select id from trips where id = ? and household_id = ?)'
  const cols = ITEM_COLS.split(', ') as (keyof ItemRow)[]
  const statements = ops.map((op) => {
    if (op.kind === 'insert')
      return db
        .prepare(
          `insert or ignore into items (trip_id, created_at, ${ITEM_COLS})
           select t.id, ?, ${cols.map(() => '?').join(', ')} from trips t where t.id = ? and t.household_id = ?
           returning ${ITEM_COLS}`,
        )
        .bind(now, ...cols.map((c) => op.row[c]), tripId, householdId)
    const set = Object.keys(op.set) as (keyof ItemFields)[]
    return db
      .prepare(`update items set ${set.map((c) => `${c} = ?`).join(', ')} where id = ? and trip_id = ${mine} returning ${ITEM_COLS}`)
      .bind(...set.map((c) => op.set[c]!), op.id, tripId, householdId)
  })
  statements.push(
    db.prepare('update trips set rev = rev + 1 where id = ? and household_id = ? returning rev').bind(tripId, householdId),
  )
  const results = await db.batch(statements)
  const rows = new Map<string, ItemRow>()
  const missing: string[] = []
  const missedInserts: { opId: string; id: string }[] = []
  ops.forEach((op, i) => {
    const row = results[i].results[0] as ItemRow | undefined
    if (row) rows.set(row.id, row)
    else if (op.kind === 'patch') missing.push(op.opId)
    else missedInserts.push({ opId: op.opId, id: op.row.id })
  })
  // An insert that was ignored is normally one that arrived before: answer with the row as it is now
  if (missedInserts.length) {
    const r = await db
      .prepare(`select ${ITEM_COLS} from items where trip_id = ${mine} and id in (select value from json_each(?))`)
      .bind(tripId, householdId, JSON.stringify(missedInserts.map((m) => m.id)))
      .all<ItemRow>()
    for (const row of r.results) rows.set(row.id, row)
    for (const m of missedInserts) if (!rows.has(m.id)) missing.push(m.opId)
  }
  const rev = (results.at(-1)!.results[0] as { rev: number }).rev
  return { rev, items: [...rows.values()], missing }
}
