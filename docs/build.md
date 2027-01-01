# ProPack: build plan

Written 2027-01-01 from `plan.md`. Status: **phases 1, 2 and 3 and the weather built 2027-01-01**, the rest is plan

**For the Claude session that builds this:** build one phase at a time (section 8), in order, and stop after each phase so the owner can check its "done when". Read section 1 and the sections your phase points to. Where this document and `plan.md` disagree, this document wins; the differences are listed in section 10. Never read or copy from `private/` folders, `.env` / `.dev.vars` files or backups in the other projects. Ask the owner before creating accounts or databases, deploying or pushing.

---

## 1. Overview and decisions

### 1.1 In plain words

ProPack is a web app for phones. You set up your family once. For each trip you pick the type, dates, who is coming and a few extras, and the app writes a packing list: one part per person plus a shared part. You tick things off while you pack. Your partner opens the same list on their phone; you see each other's ticks within a few seconds and decide who packs what. Ticking also works without internet. After a few trips the app knows what your family really brings.

It is built in four phases. After phase 1 it is useful for one person. Phase 2 adds learning, phase 3 adds the partner, live updates and offline, phase 4 puts it on the internet. Phases 1–3 run only on the laptop, with no Docker.

Everything runs at Cloudflare: the website (Pages), a small server part (Pages Functions, in the `functions/` folder) and one small database (D1). Login emails go through Resend. **No Supabase.**

### 1.2 Where it runs: the three options compared

The owner asked whether Cloudflare could replace Supabase, and asked for a very simple database.

| | **A. Supabase** (Postgres, RLS, Auth, Realtime) | **B. Cloudflare Pages Functions + D1** (chosen) | **C. Cloudflare Workers + one SQLite Durable Object per family, WebSockets** |
|---|---|---|---|
| Offline and live sync | Realtime pushes changes, but misses them while a phone sleeps, so a refetch is needed as well: two mechanisms. Login tokens run out after 1 hour and cannot be renewed offline, which needs special handling | One mechanism: the phone asks "anything new since version N?" every 4 seconds while the list is open. Same call after being offline. Up to 4 seconds late. Login is a long-lived cookie, nothing to renew | Best live sync: instant, and one object handles a family's changes one at a time. But the most new concepts, and reconnect logic is still needed |
| Security work we own | Least: login, sessions and rate limits come ready; RLS is a second safety net under the app | **Most of the three is ours:** email-code login, sessions, rate limits, and an access check in every database call (about 300 lines, section 2.4–2.6). Kept small by having one entry point and one rule: every query names the family | Same as B, plus deciding who may connect to which object |
| Database simplicity | 4 tables, but also policies, helper functions, column grants and SQL functions | **6 small tables** (4 for data, 2 for login), plain SQL, no policies, no SQL functions | Tables inside each object, plus a shared index to find a user's family: the least simple |
| Sharing one trip with outsiders | Possible with an extra table and policies | Possible later with one extra table and one extra check | Awkward: the outsider must be let into another family's object, or trips need objects of their own |
| Code reused | Most: ProDugnad's login form, auth, migrations and RLS test patterns | All screens and components; login form and auth are rewritten (small). PrimeTime already uses D1, ProDugnad already uses Pages Functions | As B, but WebSocket code is all new |
| Local development and tests | Docker, about 10 containers | `wrangler pages dev`: one command, database is a file, no Docker | As B; a Pages project cannot contain a Durable Object, so a second project is needed |
| Backup and restore | `db dump`, restore into a project | `wrangler d1 export` to one SQL file, `wrangler d1 execute --file` to restore; plus 7 days of built-in rewind (Time Travel) | Harder: data is spread over one object per family, no export command |
| Free limits | 2 active projects per person, **probably both taken**; pauses after a week without use, so it needs a keep-alive job | 100 000 requests a day shared with the owner's other Workers; D1: 10 databases, 500 MB each, 5 million rows read and 100 000 written a day. **No pausing, no project limit problem** | Durable Objects are on the free plan (SQLite kind only): 100 000 requests a day, same row limits |
| Someone else hosting the code | Three accounts: Supabase, Cloudflare, Resend, and settings pasted into the Supabase dashboard | Two accounts: Cloudflare and Resend. Create a database, set two secrets, deploy | As B with more parts to deploy |

**Choice: B.** The reasons, in order: (1) it removes the blocker, since no Supabase place is needed and nothing pauses; (2) it gives the simplest database and the simplest sync, because one "what changed?" call covers both live updates and coming back online; (3) no Docker and fewer accounts. **The price is that login and access checks are our own code** instead of Supabase's tested parts. That risk is real and is handled by keeping the code tiny, specifying it exactly (2.4–2.6) and testing every route from the outside.

C gives the nicest live updates but is the opposite of "very simple database".

**What would change this choice:** if the owner gets a free Supabase place *and* wants ProPack open to many strangers (then proven login and RLS weigh more than simplicity); or if we cannot make the login tests in 2.7 pass cleanly. If 4-second polling ever feels slow or uses too much of the daily quota, add a Durable Object later only to push "something changed" signals; the database and the app stay as they are.

### 1.3 Decisions

| # | Decision | Why |
|---|---|---|
| D1 | React 19, Vite, TypeScript, Tailwind 4 and `node --test` as in ProDugnad; server part as Cloudflare Pages Functions with D1 | 1.2 |
| D2 | Login and database from phase 1 | Starting with phone-only storage would mean moving all data later |
| D3 | English only, plain strings in the components | Owner's decision |
| D4 | Suggestions are rules in pure TypeScript (`src/engine/`), run on the phone. No AI | Free, instant, explainable, easy to test |
| D5 | **Learning is worked out from past trips each time a list is made, not saved as counters.** Only «Always bring» / «Never suggest» are saved | A trip can never be counted twice, a corrected old list corrects the learning, and it needs no table |
| D6 | **Items are rows, not one document per trip** | With rows, a tick is one tiny change to one field of one row, so two phones ticking at once cannot overwrite each other. A trip stored as one document would need every change to read, merge and rewrite the whole list |
| D7 | Everything that is changed rarely and by one person is stored inside its parent row as JSON: who is on a trip, the trip's settings, the family's always/never choices, the family link | Four data tables instead of nine |
| D8 | Items are never deleted from a trip, only marked `removed` | Learning needs to know what was removed, and undo is free |
| D9 | An item change sends **only the fields that changed**; per field, the change that reaches the server last wins | Two phones changing different things on the same item both win. No clock comparison between phones |
| D10 | Each trip has a version number `rev` that goes up by one on every item change. Phones poll with their last `rev` | One cheap call tells a phone whether anything changed |
| D11 | Phone storage is `localStorage`: one entry per trip plus one queue | Data is small (a trip is about 30 KB); writes are instant and cannot half-finish. No extra library |
| D12 | Offline covers **an open trip** (tick, add, change, assign, review). Making a trip, family changes and the family link need internet | Keeps the hard part small |
| D13 | No code-split pages; own small service worker written by a build script | Makes the offline copy simple, no plugin to keep updated |
| D14 | **One way to share: the family link.** It expires after 7 days and can be renewed. Sharing a single trip with outsiders is postponed | Owner asked for sharing with a partner. One-trip guests need a second access path through every query (10.2) |
| D15 | Everyone in the family has the same rights. A user is in one family | A family does not need admins |
| D16 | Look: ProDugnad's light style with Trafikkvakt's dark mode; new brand colour (suggest deep teal `#0f4c5c`) and a suitcase logo; «PRO» faded as in the other apps | Owner can change the colour in one place (`src/index.css`) |

### 1.4 House rules (all of the owner's apps)

- Never `alert`, `confirm` or `prompt`: use `useConfirm()` or `Sheet`. The confirm button says what happens («Remove», «Log out»)
- No full stop after the last sentence of any text on screen. Full stops only between sentences
- No «+» in front of button or link labels («Add item», «New trip»)
- Phone first: big touch rows (at least 44 px), dialogs at the bottom and above the keyboard
- No real names, addresses, account ids or keys in the repo. Test and seed data use made-up people («Adult A», «Child C») and `@example.com` addresses
- Dates shown as `12 Feb 2027` (`en-GB`), weeks start on Monday

---

## 2. Database, access and login

### 2.1 Tables

One migration file, `migrations/0001_init.sql` (SQLite). Ids are text UUIDs; *client id* means the phone makes it with `newId()`. Times are ISO text in UTC written by the server (`new Date().toISOString()`), dates are `YYYY-MM-DD` text. D1 enforces foreign keys by default.

```sql
create table households (
  id                text primary key,
  name              text not null,
  prefs             text not null default '{}',   -- JSON, see below
  invite_code       text unique,                  -- null = no live family link
  invite_expires_at text,
  created_at        text not null
);

create table people (                              -- everyone you pack for
  id           text primary key,                   -- client id
  household_id text not null references households(id) on delete cascade,
  name         text not null,                      -- 1–40 characters
  age_group    text not null check (age_group in ('adult','child','baby')),
  email        text unique,                        -- set = this person can log in. Null for children without a phone
  sort         integer not null default 0,
  created_at   text not null
);
create index people_household on people (household_id);

create table trips (
  id           text primary key,                   -- client id
  household_id text not null references households(id) on delete cascade,
  name         text not null,                      -- 1–60
  trip_type    text not null check (trip_type in ('beach','city','ski','cabin','camping','tournament','family')),
  start_date   text not null,
  end_date     text not null check (end_date >= start_date),
  settings     text not null,                      -- JSON: { climate, flying, driving, swimming, laundry, abroad, destination }
  people       text not null,                      -- JSON array of people ids: who is coming
  imported     integer not null default 0,         -- 1 = made from a pasted old list
  reviewed_at  text,
  rev          integer not null default 0,         -- goes up by 1 on every item change
  created_at   text not null
);
create index trips_household on trips (household_id, start_date);

create table items (
  id         text primary key,                     -- client id
  trip_id    text not null references trips(id) on delete cascade,
  person_id  text references people(id) on delete cascade,   -- who it is FOR. Null = «Shared»
  packer_id  text references people(id) on delete set null,  -- who PACKS it. Null = not decided
  item_key   text not null,                        -- identity across trips, see 3.2
  name       text not null,                        -- 1–60
  category   text not null,                        -- one of 4.1
  qty        integer not null default 1 check (qty between 1 and 99),
  rule_qty   integer,                              -- what the plain formula gave, before learning. Never changes
  packed     integer not null default 0,
  state      text not null default 'list' check (state in ('list','maybe','removed')),
  suggested  text check (suggested in ('list','before','maybe')),  -- where the app first put it. Null = the user added it
  origin     text not null check (origin in ('rule','learned','manual','import','review')),
  reason     text,                                 -- JSON, why it was suggested (3.1)
  review     text check (review in ('not_used','missed')),
  created_at text not null
);
create index items_trip on items (trip_id);

create table login_codes (
  id         integer primary key autoincrement,
  email      text not null,
  code_hash  text not null,
  ip         text not null,
  attempts   integer not null default 0,
  created_at text not null,
  expires_at text not null
);
create index login_codes_email on login_codes (email, created_at);

create table sessions (
  token_hash text primary key,
  email      text not null,
  created_at text not null,
  expires_at text not null
);
```

What was merged away, and why it is safe:

- **No users table and no members table.** A user is an email address. `people.email` says which person they are and, through that row, which family. `unique` on it means one family per user
- **No trip-people table.** `trips.people` is a small list changed only on the «Edit trip» page. Ids of people who were later deleted may linger in it; the app ignores unknown ids
- **No prefs table.** `households.prefs` is JSON `{ "<item_key>|<person_id or empty>": { "pref": "always"|"never", "name": …, "category": … } }`. It is changed with a single `json_set` / `json_remove` statement, so two phones cannot overwrite each other's choice
- **No invites table.** One family link at a time, two columns on `households`
- **No learning table** (D5)

The changeable item fields are `person_id`, `packer_id`, `name`, `category`, `qty`, `packed`, `state`, `review`. Everything else on an item is fixed when it is created.

### 2.2 The one entry point

All server code is reached through `functions/api/[[path]].ts`, which holds a route table. Nothing else in `functions/` answers requests. For every request, in this order:

1. Find the route by method and path; none → 404 `NOT_FOUND`
2. Anything but GET: the `Origin` header must equal the request's own origin, the content type must be `application/json`, the body at most 256 KB; else 403 `BAD_ORIGIN` / 400 `BAD_REQUEST`
3. Unless the route is marked `open` (only the two login routes): read the session cookie (2.5); none or expired → 401 `NOT_LOGGED_IN`
4. Unless the route is marked `noFamily`: the user must have a `people` row; none → 403 `NO_FAMILY`
5. Call the handler with `ctx = { db, email, me, householdId, now, ip }`
6. Errors thrown as `new ApiError(status, 'CODE')` become `{ "error": "CODE" }`; anything else becomes 500 `SERVER_ERROR` with the details only in the log

Step 3 costs one query: `select s.email, s.expires_at, p.id, p.household_id, p.name from sessions s left join people p on p.email = s.email where s.token_hash = ?`.

Every response from `/api/*` has `Cache-Control: no-store`.

### 2.3 Access checks without RLS

There is one rule, and it is enforced by how the code is laid out, not by remembering:

- **Handlers never write SQL.** All SQL is in `functions/_lib/db.ts`, and every function there takes `householdId` as its first argument and puts it in the `where`. There is no function that reads or changes a family's data without it
- Trips: `… where id = ? and household_id = ?`
- Items: the handler first calls `tripRev(householdId, tripId)` (which is the access check: no row → 404), then every item statement has `where id = ? and trip_id = ?` with that checked trip id. An item id from another trip simply matches nothing
- `person_id` and `packer_id` sent by a phone must be ids of people in the caller's family (`peopleIds(householdId)` loaded once per request); else the op is rejected
- All incoming fields are checked by pure functions in `functions/_lib/validate.ts` (types, lengths, allowed values, only the changeable fields). The same file is used by the tests
- «Not yours» and «does not exist» both answer 404, so ids cannot be probed

`tests/api.test.mjs` keeps a list of every route with a "family B tries it on family A's data" case, and fails if the route table has a route that the list does not cover.

### 2.4 Routes

All under `/api`. JSON in and out. «family» = needs a family (the default).

| Route | Marked | Does |
|---|---|---|
| `POST /login/start` `{email}` | open | 2.5 |
| `POST /login/verify` `{email, code}` | open | 2.5 |
| `POST /logout` | noFamily | Deletes the session row, clears the cookie |
| `GET /me` | noFamily | `{ email, me, household, people }` or `{ email, household: null }`. `household` includes `prefs`, and the family link if one is live |
| `POST /household` `{name, myName, personId}` | noFamily | Makes a family and the caller's own person (adult, with their email). Already has one → 409 `ALREADY_IN_FAMILY` |
| `PATCH /household` `{name}` | family | |
| `DELETE /household` | family | «Delete everything»: deletes the household (trips, items and people go by cascade) **and all sessions and login codes of its members' emails**. Nothing personal is left |
| `POST /people`, `PATCH /people/:id`, `DELETE /people/:id` | family | Add, rename / change age group / sort, remove. A person with an email cannot be deleted (remove them as a member first) → 409 `HAS_LOGIN`. Deleting removes their items on all trips (cascade) and bumps `rev` on those trips |
| `DELETE /members/:personId` | family | Takes the login away from a person: sets `email` to null and deletes that email's sessions. On yourself = leaving. The last person with a login → 409 `LAST_MEMBER` |
| `POST /prefs` `{key, personId, pref, name, category}` | family | `pref` null removes the choice |
| `POST /invite` | family | Makes or **renews** the family link: new `invite_code = randomCode(24)`, `invite_expires_at = now + 7 days`. The old code stops working at once. Returns `{code, expiresAt}` |
| `DELETE /invite` | family | «Stop link»: sets both columns to null |
| `GET /invite/:code` | noFamily | Preview: `{ familyName, invitedBy, candidates: [{personId, name}] }` where candidates are the people without an email. Unknown → 404 `INVITE_UNKNOWN`; past its time → 410 `INVITE_EXPIRED` |
| `POST /invite/:code/join` `{personId}` or `{name}` | noFamily | 2.6 |
| `GET /trips` | family | List with `total` and `packed` counts (`state = 'list'` items only), one query with `group by` |
| `POST /trips` `{trip, items}` | family | Makes a trip with all its items in one `db.batch` (one transaction). Items go in as **one** statement: `insert into items (…) select … from json_each(?)`. Also used for pasted old lists (`imported: 1`) |
| `GET /trips/:id?rev=N` | family | If the trip's `rev` equals `N`: `{ rev }` only. Otherwise `{ rev, trip, items }` with every item of the trip. Reads `rev` first, then the items |
| `PATCH /trips/:id` `{name, start_date, end_date, settings, people, reviewed_at}` | family | Any subset. If `people` loses someone, their items on this trip are deleted in the same batch. Bumps `rev` |
| `DELETE /trips/:id` | family | |
| `POST /trips/:id/ops` `{ops}` | family | 5.3. At most 50 ops |
| `GET /history` | family | The newest 60 trips that are imported or have `end_date` before tomorrow, with the learning fields of their items (`item_key, person_id, name, category, qty, rule_qty, state, review, packed`). One query |

`randomCode(24)`: 24 characters from `crypto.getRandomValues` over an alphabet of 32 letters and digits without look-alikes (120 bits). It cannot be guessed, so the invite routes need no rate limit beyond needing a login.

### 2.5 Login with an email code

This replaces Supabase Auth, so it is specified exactly. All of it lives in `functions/_lib/auth.ts` (about 150 lines). Secrets: `AUTH_SECRET` (32 random bytes, set with `wrangler pages secret put`) and `RESEND_API_KEY`; plain setting `MAIL_FROM`.

**`POST /login/start`**
1. `email` = trimmed, lower case; must look like an address and be at most 200 characters, else 400 `INVALID_EMAIL`
2. Clean up: delete `login_codes` older than 24 hours and `sessions` past `expires_at`
3. Limits, counted in `login_codes` over the last hour: 5 for this email, 20 for this IP (`CF-Connecting-IP`); and 40 in total over the last 24 hours (protects the shared Resend allowance of 100 emails a day). Over any → 429 `TOO_MANY`
4. Code = 6 digits from `crypto.getRandomValues` without modulo bias. Make older codes for this email expire (do not delete them: the limits in step 3 count them). Store `code_hash = HMAC-SHA-256(AUTH_SECRET, email + ':' + code)`, `expires_at = now + 10 minutes`
5. Send the email through Resend's HTTP API: subject «Your ProPack code», the code in large digits, «The code works for 10 minutes. If you did not ask for it, ignore this email». **Code only, no link** (mail filters open links, which is why ProDugnad dropped them)
6. Always answer `{ ok: true }`, whether or not the address is known

**`POST /login/verify`**
1. Take the newest code row for the email that has not expired. None → 400 `WRONG_CODE`
2. `update login_codes set attempts = attempts + 1 where id = ? and attempts < 5 returning id`. No row → 400 `WRONG_CODE` (the code is burnt after 5 tries; a new one must be requested, which is rate limited)
3. Compare the HMAC of the typed code with `code_hash` in constant time (compare two digests byte by byte without early exit). Wrong → 400 `WRONG_CODE`
4. Right: make the code expire (again not deleted, because of the limits). Token = 32 random bytes as base64url. Insert `sessions (token_hash = SHA-256(token), email, expires_at = now + 180 days)`
5. Set the cookie: `__Host-propack=<token>; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=15552000`. Answer as `GET /me`

With 5 tries per code and 5 codes an hour, guessing a 6-digit code succeeds about once in 40 000 hours of trying per address.

**Sessions**
- The token exists only in the cookie; the database holds its hash, so a leaked backup cannot be used to log in. JavaScript cannot read the cookie, so a script injected into the page could not steal the login
- Sliding: when a valid session has less than 150 days left, push `expires_at` and the cookie to 180 days again. Someone who opens the app at least twice a year stays logged in
- `POST /logout` deletes the row. Removing a member deletes their rows

**Cross-site requests:** `SameSite=Lax` keeps the cookie off other sites' POSTs, and step 2 of 2.2 (same `Origin`, JSON only) stops the rest. GET routes never change anything.

**Response headers** (`public/_headers`): a Content-Security-Policy of `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'` (phase 5 adds the two Open-Meteo hosts), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: DENY`. So `index.html` may not contain inline scripts: ProDugnad's «could not start» script moves to `public/cant-start.js`.

**Development mode:** when the setting `DEV` is `"1"` **and** there is no `RESEND_API_KEY`, no email is sent, the code is printed in the terminal and returned as `devCode` (the login form fills it in), and the cookie is named `propack` without `Secure` so it works over plain http on the home Wi-Fi. `DEV` exists only in the untracked `.dev.vars`. Phase 4 has a check that the live site never returns `devCode`.

Never log a code, a token or a cookie.

### 2.6 Joining a family

The link is `/join/<code>`. The page shows «Adult A invites you to their family on ProPack», asks for login if needed, then «Who are you?» (pick yourself from the people without a login, or type a new name), then a **Join** button. Opening the link changes nothing (mail and chat apps open links to check them); only Join does. The link is not used up: it works until it expires (7 days), is stopped, or is renewed. Expiry never removes people who already joined.

`POST /invite/:code/join`, in order:
1. Household with that `invite_code`: none → 404 `INVITE_UNKNOWN`; `invite_expires_at <= now` → 410 `INVITE_EXPIRED`
2. Caller already in this family → answer as `GET /me` (safe to call twice)
3. Caller in another family: if that family has no other person with an email and no trips, delete it and carry on (they made an empty one by mistake). Otherwise 409 `ALREADY_IN_FAMILY`
4. `personId` given: it must be in this family and have no email, else 409 `PERSON_TAKEN`; set its `email`. `name` given instead: insert a new adult with the email; blank → 400 `INVALID_NAME`
5. Answer as `GET /me`

A family link gives everything: all trips, all people, what the app has learned, and the right to invite and delete. That is why it expires, why the Family page shows who has a login, and why a member can be removed.

**One trip only, for friends outside the family, is not built** (10.2). If it is wanted later: one table `trip_guests (trip_id, email, person_id)`, one more condition in `tripRev()`, and a trip link. Nothing in this plan blocks that.

### 2.7 Server tests

`scripts/test-api.mjs` wipes a throw-away local database folder, applies the migrations, starts `wrangler pages dev` with `DEV=1`, waits for the port, runs `node --test tests/*.test.mjs`, and stops it. Tests talk to it with `fetch` and keep cookies themselves (`tests/helpers.mjs`: `makeUser(label)` logs in with the returned `devCode`).

`tests/api.test.mjs`:
- **Not logged in:** every route except the two login routes answers 401; no cookie, a made-up cookie and an expired session all count as not logged in
- **Login:** a wrong code fails; the sixth try on a code fails even when right; an 11-minute-old code fails; a used code fails; a new code kills the old one; the sixth request in an hour for one email → 429; the cookie has `HttpOnly` and `SameSite=Lax`; after logout the old cookie answers 401; the database holds no plain code and no plain token
- **Other family:** for every route in the route table, B against A's ids gets 404 or an empty result and A's data is unchanged (2.3). B cannot move an item to another trip, set `person_id` to one of A's people, or change a fixed field
- **No family:** a logged-in user without a family gets 403 on family routes
- **Cross-site:** a POST with another `Origin`, or with a form content type, is refused
- **Family link:** unknown, expired, stopped and renewed-away codes fail with the right code; joining twice is harmless; `PERSON_TAKEN`; `ALREADY_IN_FAMILY` and the empty-family case; a removed member gets 403 `NO_FAMILY` on family routes and their old cookie is dead; `LAST_MEMBER`
- **Delete everything:** A's rows, sessions and codes are gone; B's are untouched

`tests/validate.test.ts` and `tests/auth.test.ts` (pure): field checks; code is always 6 digits; the HMAC differs per email; constant-time compare.

---

## 3. Suggestions and learning

Everything here is pure TypeScript in `src/engine/`: no React, no network, no `Date.now()`, no randomness. Same input always gives the same output. Files import each other with `.ts` endings and use only erasable syntax, so `node --test` runs them directly (as ProDugnad's tests do). It runs on the phone; the server only stores the result.

### 3.1 Types

```ts
export type TripType = 'beach' | 'city' | 'ski' | 'cabin' | 'camping' | 'tournament' | 'family'
export type AgeGroup = 'adult' | 'child' | 'baby'
export type Climate = 'warm' | 'mild' | 'cold'
export type Place = 'list' | 'before' | 'maybe'          // 'before' = «You brought this before»

export interface TripInput {
  type: TripType
  nights: number                 // end date minus start date; 0 = day trip
  climate: Climate
  flying: boolean; driving: boolean; swimming: boolean; laundry: boolean; abroad: boolean
  people: { id: string; ageGroup: AgeGroup }[]            // who is coming
}

export interface PastItem {
  key: string; personId: string | null; name: string; category: Category
  qty: number; ruleQty: number | null
  state: 'list' | 'maybe' | 'removed'
  review: 'not_used' | 'missed' | null
}
export interface PastTrip { id: string; type: TripType; endDate: string; items: PastItem[] }   // only counted trips, see 3.4

export interface Pref { key: string; personId: string | null; pref: 'always' | 'never'; name: string; category: Category }

export type Reason =
  | { kind: 'rule' }                              // from the starter list
  | { kind: 'brought'; times: number }            // «You brought this on your last 2 ski trips»
  | { kind: 'broughtOnce' }                       // «You brought this on your last ski trip»
  | { kind: 'related'; type: TripType }           // «You brought this on a cabin trip»
  | { kind: 'everywhere' }                        // «You bring this on every kind of trip»
  | { kind: 'missed' }                            // «You missed this last time»
  | { kind: 'removedTwice' }                      // «You left this out the last 2 times»
  | { kind: 'always' }                            // «You chose to always bring this»

export interface Suggestion {
  key: string; name: string; category: Category
  personId: string | null
  qty: number; ruleQty: number | null
  place: Place
  origin: 'rule' | 'learned'
  reason: Reason
}

export function suggest(trip: TripInput, starter: StarterItem[], history: PastTrip[], prefs: Pref[]): Suggestion[]
```

Output order: by person in the order of `trip.people`, shared last; inside each by category order (4.1), then name. The page turns each `Suggestion` into an item: `state` = `'list'` for place `list`, otherwise `'maybe'`; `suggested` = `place`.

Other exported pure functions: `itemKey(name, starter)`, `ruleQty(item, trip)`, `countedTrips(trips, today)`, `outcome(items)`, `parsePastedList(text)`, `reasonText(reason, tripType)`.

### 3.2 Item identity

`itemKey(name, starter)`: normalise the name (trim, lower case, collapse spaces, drop a leading number like `3 ` or `3x `, drop trailing punctuation). If it equals a starter item's normalised `name` or one of its `aliases`, return that item's `key`. Otherwise return `'c:' + normalised`. The «Add item» field offers matches from the starter list and from the family's history while typing, so most adds get an exact key.

History is keyed by **(key, personId)**. Shared items have `personId` null. So one child's teddy never shows up for the other child.

### 3.3 Step 1: the plain rules (no history)

A starter item (format in 4.2) is a candidate for a person when the person's age group is in `for` (person items), or once for the trip (shared items; if it has `needs`, only when someone of that age group is coming), **and** at least one of its `rules` matches the trip. A rule matches when every field it names fits the trip (`types` contains the trip type, `climate` contains the trip climate, `flying: true` means the trip has flying, `minNights` ≤ nights). An empty rule `{}` always matches. The item's base place is the best `level` among the matching rules (`list` beats `maybe`; default `list`).

**Number** (`ruleQty`), from the item's `qty` (default `{ n: 1, per: 'trip' }`):

```
nightsEff = nights, but at most 4 when trip.laundry and per is 'night' or 'day' and item.wash !== false
per 'trip'      → n
per 'night'     → ceil(n × nightsEff) + (plus ?? 0)
per 'day'       → ceil(n × (nightsEff + 1)) + (plus ?? 0)
per 'traveller' → n × trip.people.length
then: at most `max` if given, at most 99. A result below 1 means the item is left out
```

Example from `plan.md`, socks `{ n: 1, per: 'night', plus: 1, max: 7 }`: 2 nights → 3, 10 nights → 7, 10 nights with a washing machine → 5.

### 3.4 Step 2: what counts as history

`countedTrips(trips, today)` keeps a trip when it is `imported`, **or** `end_date < today` and at least one of its items is packed (a list nobody ticked was not really used). The trip being made is never in its own history.

**A trip is counted once because nothing is counted at all until a new list is made:** each time, the engine reads the finished trips as they are now. For one trip and one (key, person), all rows are boiled down to a single **outcome**, so duplicates cannot count twice either:

| Outcome | When (first match wins) |
|---|---|
| `M` missed | any row has `review = 'missed'` |
| `P` brought | any row has `state = 'list'` and `review` is not `'not_used'` |
| `D` dropped | any row has `state = 'removed'` or `review = 'not_used'` |
| `I` ignored | any row has `state = 'maybe'` (offered, never touched) |
| none | no rows |

Consequences worth knowing: fixing an old list fixes the learning; deleting a trip forgets what it taught.

### 3.5 Step 3: similar trips

| Relation | Trip types | Used for |
|---|---|---|
| **same** | the same type | Everything below: automatic adding, moving to «Maybe», numbers |
| **related** | city ↔ family, cabin ↔ camping, cabin ↔ ski | Only the weak hint «You brought this before» |
| other | all other pairs | Nothing, except the «every kind of trip» rule |

So ski goggles never reach a beach list, but hand warmers from a ski trip are offered (one tap to add) on a cabin trip.

### 3.6 Step 4: the decision for one (key, person)

Candidates are: every starter candidate from step 1, every (key, person) found in counted history where the person is on this trip (or the item is shared), and every `always` pref that fits a person on this trip. For each:

```
same    = outcomes on counted trips of the same type, newest first (by endDate, then id)
ignored = number of I at the start of `same`
seq     = `same` without the I
drops   = number of D at the start of seq
rest    = seq after those D
plus    = number of P or M at the start of rest (stop at the first D)
missed  = one of those `plus` entries is an M

1. pref 'never'                    → leave out
2. pref 'always'                   → list, reason always
3. drops ≥ 2                       → maybe, reason removedTwice
   drops = 1 and taken off the list → maybe, reason removed (owner's choice 2027-01-01; «not used» still needs 2)
   (neither when the starter rules do not have it and it was never brought: typed by mistake)
4. learned level:
     missed                        → list,   reason missed
     plus ≥ 2                      → list,   reason brought(times: plus)
     P or M on ≥ 3 different trip types, over all counted trips
                                   → list,   reason everywhere
     plus = 1                      → before, reason broughtOnce
     P or M on a related type      → before, reason related(type of the newest such trip)
     otherwise                     → none
   if the level is `before` and ignored ≥ 2 → none     (offered twice, never taken: stop nagging)
5. place = the higher of base place (step 1) and learned level, where none < maybe < before < list
   origin = 'rule' and reason = rule when the base place is the higher or they are equal, else 'learned'
   nothing from either → leave out
```

Read as precedence, highest first: **never → always → removed twice in a row → missed / brought twice / every kind of trip → brought once / related → starter rules.** The newest trips decide: a drop only counts while it is at the front of the sequence, so adding the item again once puts it back.

How the rows of `plan.md`'s table come out:

| `plan.md` row | Here |
|---|---|
| Added yourself | `P` once → place `before` |
| Added on 2 similar trips | Taking it from «You brought this before» on the second trip is the second `P` → `list` |
| Removed once | `maybe` the next time |
| «Not used» once | `drops = 1`, looks past it → stays |
| Removed or «not used» on 2 | `drops = 2` → `maybe` |
| «Missed it» | `M` → `list` until it is dropped twice in a row |
| Always / never | Rules 1 and 2 |

### 3.7 Step 5: the number

- Starter item with a formula: `base = ruleQty(item, trip)`. Take the two newest same-type counted trips where the outcome was `P` and `ruleQty` is set, and for each `r = qty / ruleQty` (use the row with `state = 'list'`; if several, the largest `qty`). If there are two and both `r < 1` or both `r > 1`: `qty = clamp(ceil(base × (r1 + r2) / 2 − 0.000001), 1, 99)`. Otherwise `qty = base`. The item always stores the plain `base` in `rule_qty`, so a learned number that the user keeps does not un-learn itself
- Item without a formula (own items): the `qty` from the newest same-type `P`, else from the newest `P` of any type, else 1

### 3.8 Worked examples (each becomes a test in `tests/engine.test.ts`)

Family: Adult A, Adult B, Child C, Child D. A tiny test starter list: `socks` (person, all, `{n:1, per:'night', plus:1, max:7}`), `t-shirt` (person, all, `{n:1, per:'night', max:7}`), `ski-helmet` (person, rule `{types:['ski']}`), `passport` (shared, rule `{abroad:true}`, `{n:1, per:'traveller'}`), `swimsuit` (person, rules `{types:['beach']}` and `{swimming:true}`), `board-games` (shared, rule `{types:['cabin'], level:'maybe'}`). "Ski 1, Ski 2 …" are counted ski trips, oldest first, 3 nights unless said.

| # | Given | Expect on the next trip |
|---|---|---|
| 1 | No history, ski, 3 nights, 4 people | Each person: `socks` 4, `t-shirt` 3, `ski-helmet` 1, all `list`/`rule`. No `passport`, no `swimsuit`, no `board-games` |
| 2 | Same but 10 nights, then 10 nights with laundry | `socks` 7 then 5; `t-shirt` 7 then 4 |
| 3 | Day trip (0 nights) | `socks` 1; `t-shirt` left out |
| 4 | City, abroad, 4 people | Shared `passport` 4 |
| 5 | Ski 1: A added `c:hand warmers` by hand | Ski: for A, place `before`, reason `broughtOnce`. Nothing for B, C, D |
| 6 | As 5, and on Ski 2 A moved it to the list | Ski: `list`, reason `brought(2)`, origin `learned` |
| 7 | As 5, and on Ski 2 and Ski 3 it stayed untouched in «You brought this before» | Ski: not suggested |
| 8 | Ski 1: C's `ski-helmet` removed | Ski: still `list` for C |
| 9 | Ski 1 and Ski 2: C's `ski-helmet` removed | Ski: `maybe` for C, reason `removedTwice`; still `list` for D |
| 10 | As 9, and on Ski 3 C's helmet moved back to the list | Ski: `list` for C |
| 11 | Ski 1: `c:lip balm` (shared) marked «missed» | Ski: shared `list`, reason `missed` |
| 12 | As 11, then removed on Ski 2 and Ski 3 | Ski: `maybe` |
| 13 | `c:hand warmers` for A brought on Ski 1 and Ski 2 | Beach: not suggested. Cabin: `before`, reason `related('ski')` |
| 14 | `c:e-reader` for A brought on one beach, one city and one cabin trip | Ski: `list`, reason `everywhere` |
| 15 | As 14, plus removed on Ski 1 and Ski 2 | Ski: `maybe` (rule 3 beats «everywhere») |
| 16 | Pref `never` on `ski-helmet` for C; pref `always` on `c:teddy` for C | Ski: no helmet for C, helmet for D; `c:teddy` `list` for C with reason `always`, even with no history |
| 17 | Ski 1 and Ski 2 (7 nights): A changed `t-shirt` from 7 to 5 | Ski 7 nights: 5. Ski 3 nights: 3 (`ceil(2.14)`). `rule_qty` stored as 7 and 3 |
| 18 | As 17, then Ski 3 (7 nights) kept at 5 | Ski 7 nights: still 5 |
| 19 | Ski 1: 7 → 5. Ski 2: 7 → 8 | Ski 7 nights: 7 (changes disagree) |
| 20 | Ski 1 has two rows `c:hand warmers` for A, one on the list and one removed | Outcome `P`, counts once: next ski trip `before` |
| 21 | A ski trip that ended but has nothing ticked; a ski trip that ends today | `countedTrips` drops both |
| 22 | An imported beach list with `snorkel` as an own item (shared) | Beach: shared `c:snorkel`, place `before` |
| 23 | Any of the above run twice | Identical output |
| 24 | Person D not on this trip, history has items for D | Nothing for D |

`tests/starter.test.ts` checks the real starter list: keys unique and kebab-case, every category valid, every item reachable by at least one trip type, and for four sample trips (ski weekend for 4, beach week flying abroad for 4, city weekend for 2 adults, camping 2 nights with a baby) each person gets between 8 and 20 `list` items and the shared part at most 25.

---

## 4. Starter list

### 4.1 Categories (in display order)

`clothes`, `outerwear`, `shoes`, `toiletries`, `health`, `documents` (shown as «Documents and money»), `electronics`, `baby`, `sleep`, `gear` («Activity gear»), `food` («Food and kitchen»), `fun` («Entertainment»), `other`. Own items get `other` unless the user picks one.

### 4.2 Format

One file, `src/engine/starter.ts`, part of the app (so it is there offline and versioned with the code). Not a database table.

```ts
export type Category = 'clothes' | 'outerwear' | 'shoes' | 'toiletries' | 'health' | 'documents'
  | 'electronics' | 'baby' | 'sleep' | 'gear' | 'food' | 'fun' | 'other'

export interface Rule {
  types?: TripType[]; climate?: Climate[]
  flying?: boolean; driving?: boolean; swimming?: boolean; abroad?: boolean
  minNights?: number
  level?: 'list' | 'maybe'          // default 'list'
}
export interface StarterItem {
  key: string                       // kebab-case. Never rename or reuse a key: history points at it
  name: string
  category: Category
  scope: 'person' | 'shared'
  for?: AgeGroup[]                  // person items only; default all three
  needs?: AgeGroup                  // shared items only: include only when someone of this age group is coming
  rules: Rule[]                     // included when any rule matches; {} = always
  qty?: { n: number; per: 'trip' | 'night' | 'day' | 'traveller'; plus?: number; max?: number }
  wash?: false                      // not reduced by a washing machine (nappies)
  aliases?: string[]
}
```

### 4.3 Draft sample (about 70 of the 200)

`A` = adult, `C` = child, `B` = baby; no letters = everyone. «all» = rule `{}`. Rules separated by `;` are alternatives. Numbers as `n/per +plus ≤max`.

| key | name | cat | scope, for | rules | qty |
|---|---|---|---|---|---|
| `underwear` | Underwear | clothes | person A C | all | 1/night +1 ≤8 |
| `socks` | Socks | clothes | person A C | all | 1/night +1 ≤7 |
| `t-shirt` | T-shirts | clothes | person A C | all | 1/night ≤7 |
| `trousers` | Trousers | clothes | person A C | all | 0.34/night ≤3 |
| `shorts` | Shorts | clothes | person A C | climate warm | 0.5/night ≤4 |
| `sweater` | Sweater | clothes | person A C | climate mild, cold | 0.34/night ≤2 |
| `pyjamas` | Pyjamas | clothes | person A C | minNights 1 | 1 |
| `bodysuit` | Bodysuits | clothes | person B | all | 2/day ≤12 |
| `wool-base-layer` | Wool base layer | clothes | person | ski; climate cold | 0.5/night ≤3 |
| `swimsuit` | Swimsuit | clothes | person | beach; swimming | 1 |
| `nice-outfit` | Nice outfit | clothes | person A C | city, family; all maybe | 1 |
| `team-kit` | Team kit | clothes | person C | tournament | 1 |
| `rain-jacket` | Rain jacket | outerwear | person A C | camping, cabin, tournament; climate mild; all maybe | 1 |
| `warm-jacket` | Warm jacket | outerwear | person | climate cold | 1 |
| `ski-jacket-trousers` | Ski jacket and trousers | outerwear | person | ski | 1 |
| `hat-gloves` | Hat and gloves | outerwear | person | ski; climate cold | 1 |
| `sun-hat` | Sun hat | outerwear | person | beach; climate warm | 1 |
| `everyday-shoes` | Everyday shoes | shoes | person A C | all | 1 |
| `sandals` | Sandals | shoes | person A C | beach; climate warm | 1 |
| `winter-boots` | Winter boots | shoes | person A C | ski; climate cold | 1 |
| `hiking-boots` | Hiking boots | shoes | person A C | camping; cabin maybe | 1 |
| `football-boots` | Football boots | shoes | person C | tournament | 1 |
| `toothbrush` | Toothbrush | toiletries | person A C | minNights 1 | 1 |
| `toothpaste` | Toothpaste | toiletries | shared | minNights 1 | 1 |
| `toiletry-bag` | Toiletry bag | toiletries | person A | minNights 1 | 1 |
| `sunscreen` | Sunscreen | toiletries | shared | beach, ski; climate warm | 1 |
| `towel` | Towel | toiletries | person | beach, camping; swimming | 1 |
| `medicines` | Own medicines | health | person A C | abroad; all maybe | 1 |
| `first-aid` | Plasters and first aid | health | shared | camping, cabin, ski, tournament; all maybe | 1 |
| `painkillers` | Painkillers | health | shared | minNights 1 | 1 |
| `insect-repellent` | Insect repellent | health | shared | camping; cabin + climate warm | 1 |
| `passport` | Passports | documents | shared | abroad | 1/traveller |
| `tickets` | Tickets | documents | shared | flying | 1 |
| `wallet-cards` | Wallet and cards | documents | person A | all | 1 |
| `health-card` | European health card | documents | shared | abroad maybe | 1 |
| `driving-licence` | Driving licence | documents | shared | driving | 1 |
| `house-keys` | Keys for where you stay | documents | shared | cabin | 1 |
| `phone-charger` | Phone charger | electronics | person A | all | 1 |
| `power-bank` | Power bank | electronics | shared | camping, tournament; flying maybe | 1 |
| `headphones` | Headphones | electronics | person A C | flying; all maybe | 1 |
| `travel-adapter` | Travel adapter | electronics | shared | abroad maybe | 1 |
| `tablet` | Tablet | electronics | shared | flying maybe; driving maybe | 1 |
| `nappies` | Nappies | baby | person B | all | 6/day ≤40, wash false |
| `wet-wipes` | Wet wipes | baby | shared, needs B | all | 1 |
| `baby-food` | Baby food and bottles | baby | person B | all | 1 |
| `pushchair` | Pushchair | baby | person B | all | 1 |
| `travel-cot` | Travel cot | baby | person B | minNights 1 | 1 |
| `cuddly-toy` | Cuddly toy | sleep | person C B | minNights 1 | 1 |
| `sleeping-bag` | Sleeping bag | sleep | person | camping; cabin maybe | 1 |
| `sleeping-mat` | Sleeping mat | sleep | person | camping | 1 |
| `bed-linen` | Bed linen | sleep | shared | cabin | 1/traveller |
| `tent` | Tent | gear | shared | camping | 1 |
| `head-torch` | Head torch | gear | shared | camping; cabin maybe | 2 |
| `skis-poles` | Skis and poles | gear | person A C | ski | 1 |
| `ski-boots` | Ski boots | gear | person A C | ski | 1 |
| `ski-helmet` | Ski helmet | gear | person A C | ski | 1 |
| `ski-goggles` | Ski goggles | gear | person A C | ski | 1 |
| `ski-pass` | Ski pass | gear | shared | ski maybe | 1 |
| `beach-toys` | Beach toys | gear | shared | beach | 1 |
| `swim-goggles` | Swim goggles | gear | person C | beach; swimming maybe | 1 |
| `shin-guards` | Shin guards | gear | person C | tournament | 1 |
| `water-bottle` | Water bottle | gear | person A C | camping, tournament, ski; all maybe | 1 |
| `day-backpack` | Day backpack | gear | shared | city, ski, camping, cabin | 1 |
| `camping-stove` | Stove and gas | food | shared | camping | 1 |
| `cutlery-plates` | Plates, cups and cutlery | food | shared | camping | 1/traveller |
| `snacks` | Snacks for the trip | food | shared | driving; flying; tournament | 1 |
| `coffee` | Coffee | food | shared | cabin maybe; camping maybe | 1 |
| `book` | Book | fun | person A C | minNights 2 maybe | 1 |
| `board-games` | Board games or cards | fun | shared | cabin; camping maybe | 1 |
| `gift` | Gift for the hosts | other | shared | family | 1 |

Writing the other 130 is step 1.8. Rule of thumb: an item is `list` only if most families would pack it for that kind of trip; everything else is `maybe` or left to the family to add. The length test in 3.8 guards this.

---

## 5. Offline and live sync

### 5.1 The model

```
what the screen shows  =  applyOps( server copy , queue )
```

- **Server copy**: the trip and all its items as the server last told us
- **Queue**: our own item changes the server has not confirmed yet, oldest first
- `applyOps` is a pure function: an insert op adds a row, a patch op overwrites the named fields of the row with that id (a patch for an unknown id is skipped)

The screen never edits the server copy. That is the whole trick: there is no "undo my optimistic change" code, and a fresh copy from the server can arrive at any moment without disturbing what the user just did.

Only **items** go through the queue. Everything else is done directly and needs internet (D12).

```ts
type Op =
  | { opId: string; tripId: string; kind: 'insert'; row: ItemRow }                        // full new row, id made on the phone
  | { opId: string; tripId: string; kind: 'patch'; id: string; set: Partial<ItemFields> } // only the changed fields
// ItemFields = person_id, packer_id, name, category, qty, packed, state, review
```

### 5.2 Storage on the phone (`localStorage`)

| Key | Content |
|---|---|
| `propack:user` | `{ email }` of the user logged in on this phone |
| `propack:<email>:home` | Family, people, prefs and the trip list as last fetched |
| `propack:<email>:trip:<tripId>` | `{ trip, items, rev, minRev }`: the server copy |
| `propack:<email>:queue` | `Op[]` for all trips, oldest first |
| `propack:mode` | Light / dark choice (not personal, survives logout) |

Rules: every change to the queue is read-change-write straight on `localStorage` (never from a copy held in memory), so a second tab cannot lose an op; other tabs pick changes up through the `storage` event. Trips that ended more than 30 days ago are dropped from the cache when the home page loads (never while they have queued ops). If a write throws (storage full or blocked), keep working in memory and show «Changes are not saved on this phone».

Why not IndexedDB: the data is small, and a synchronous write means a tick is stored before the screen even repaints. iPhone note: Safari deletes a site's script storage after 7 days without a visit unless the app is installed on the home screen (WebKit's tracking-prevention page, checked 2027-01-01). So the family should install it; the worst loss is unsent changes older than a week. The login cookie is not affected (it is set by the server).

### 5.3 Sending the queue

`flush()` runs one at a time. It takes the ops for the oldest op's trip, in order, at most 50, and sends `POST /api/trips/:id/ops`.

On the server, after the access check (2.3), each op is validated; invalid ones are put in `rejected`. The rest become one `db.batch` (one transaction), in order:

- insert → `insert or ignore into items (…) values (…) returning *`. Sending it twice is harmless
- patch → `update items set <only the sent fields> where id = ? and trip_id = ? returning *`. Sending it twice is harmless: it sets values, it never toggles or adds. No row returned → the op goes in `missing`
- last → `update trips set rev = rev + 1 where id = ? returning rev`

Answer: `{ rev, items: [rows as they now are], rejected: [opId], missing: [opId] }`.

On the phone, in this order: put the returned rows into the server copy and set `minRev = max(minRev, rev)` (one write), then remove the sent ops from the queue (one write). If the app dies between the two writes, the ops are sent again, which is harmless.

| Result | Action |
|---|---|
| 200 | As above. `rejected` and `missing` ops are dropped too and counted: «1 change could not be saved» |
| No network, timeout, 5xx, 429 | Keep the ops, stop. Try again after 5 s, 15 s, then every 60 s, and at once on the triggers below |
| 401 | Keep the ops, stop, mark «login needed» (5.7) |
| 404 | The trip is gone or no longer ours: drop its ops and its cache, show «This trip is no longer available» |
| Other 4xx | Should not happen. Drop the ops, count them, log to the console |

`flush()` is triggered by: a new op (after 300 ms, so a burst of ticks goes as one request), app start, the browser's `online` event, the page becoming visible, a successful login, and the retry timer.

### 5.4 Conflicts

Each op carries only the fields the user changed, and the server applies ops in the order they arrive. So:

- A ticks «Socks» while B changes its number → both happen
- A and B both tick the same item → same result, no conflict
- A and B change the same field → the one that reaches the server last wins, and both phones end up showing that
- A has been offline for hours with a tick; B unticked it meanwhile → A's tick wins when A reconnects. This is "last to arrive", not "last on the clock". It is rare, harmless for a packing list, and avoids trusting phone clocks
- A removes an item while B edits it → it stays removed with B's edit on it; «Undo» or the «Removed» list brings it back
- Both add «Sunscreen» offline → two rows. One of them removes the extra

### 5.5 Live updates and reconnecting: one call

`poll()` = `GET /api/trips/:id?rev=<rev of my server copy>`.

- Answer `{ rev }` only: nothing changed, done. (One cheap database read on the server)
- Answer with `items`: **if `rev ≥ minRev`**, replace the whole server copy and remember the new `rev`. If `rev < minRev`, the answer is older than a change of ours that the server has already confirmed: throw it away and poll again

That `minRev` rule is the only merge rule. It is needed because a poll that was already on its way can arrive just after a flush finished; without it, a confirmed tick could flicker off for a few seconds.

`poll()` runs: when the trip page opens; every **4 seconds** while the page is visible, the phone is online and the user is logged in; at once on the `online` event and when the page becomes visible again. On errors the gap doubles up to 60 seconds. It stops when the page is hidden or closed. Because the screen is `applyOps(server copy, queue)`, it does not matter whether a flush or a poll finishes first.

The trips list on the home page is fetched when the page opens and when it becomes visible; no timer.

Cost: two phones packing for an hour make about 1 800 requests; the free plan allows 100 000 a day for the whole account. If the account's daily limit is ever hit, the API fails and the app simply behaves as offline until midnight UTC.

### 5.6 Deletes

| What | How |
|---|---|
| Remove an item | Patch `state: 'removed'`. Works offline. A toast offers «Undo» (a patch back to `list`); removed items are listed at the bottom of the trip under «Removed» |
| Take a person off a trip | Online only. Their items on that trip are deleted; other phones see it on the next poll (the copy is replaced whole, so vanished rows vanish) |
| Delete a trip, remove a person from the family, delete everything | Online only, confirm dialog with a red button. Other phones find out on their next poll (404) |

### 5.7 Login while offline, and logging out

The login is a cookie that lasts 180 days and is renewed by use, so there is nothing to refresh while offline.

- Auth states in `auth.tsx`: `loading`; `in` (the server said yes); `known` (`propack:user` is set but the server has not answered yet, or cannot be reached, or said 401); `out`
- At start: if `propack:user` is set, go to `known` at once and show cached pages; then call `GET /api/me`. 200 → `in` (and refresh the home cache). Network error → stay `known`. 401 → `known` with «login needed»
- In `known`, cached trips open and changes are queued as usual. Pages that need internet show «Needs internet» on their buttons
- «Login needed» (the session ended while changes were waiting, or was removed): keep the cache and the queue and show a bar «Log in again to send your 3 changes» that opens the login form with the email filled in. After login with the **same** email: flush. With **another** email: delete the first user's `propack:<email>:*` entries first
- **Log out:** if the queue is not empty, ask «3 changes are not sent yet. Log out anyway? They will be lost» with the button «Log out». Then delete `propack:user` and every `propack:<email>:*` entry (so no names stay on a borrowed phone) and call `POST /api/logout`. If that call fails because there is no internet, set `propack:logout-pending`; at the next start with internet the app calls it before anything else. (JavaScript cannot delete the cookie itself; that is what keeps it safe from injected scripts.)

The login form remembers `{ email, sentAt }` for 10 minutes, so if the phone reloads the app while the user is in the mail app reading the code, the code step is still there.

### 5.8 The status line

One small line under the trip's progress bar, from `useSyncStatus()`: nothing when all is sent and online; «Saving…» while flushing; «Offline · 3 changes waiting»; «Log in again to send your 3 changes»; «1 change could not be saved» (tap to dismiss).

### 5.9 Opening the app offline (service worker)

`scripts/make-sw.mjs` runs after `vite build`: it lists every file in `dist/` and writes `dist/sw.js` from `src/sw.template.js` with that list and a hash of it as the cache name.

- Install: cache every file in the list, then `skipWaiting()`. Activate: delete older caches, `clients.claim()`
- Fetch, same-origin GET only, **never `/api/*`**: page navigations → network first with a 3-second limit, falling back to the cached `/index.html` (any path, since the app routes itself); `/assets/*` (hashed names) → cache first; other files → network first, cache as fallback
- Registered from `main.tsx` only when `import.meta.env.PROD`
- `public/_headers`: `/sw.js` and `/index.html` get `Cache-Control: no-cache`; `/assets/*` gets `public, max-age=31536000, immutable`

Because there are no lazily loaded pages (D13), a phone still running the old script after an update never asks for a file that is gone.

A service worker needs https or `localhost`. So in phase 3, opening the app without internet can be tried on the laptop only; on phones it is checked in phase 4 (or earlier on a private `*.pages.dev` preview, if the owner says yes). Queued ticks with the app already open do work on phones in phase 3 over the home Wi-Fi.

### 5.10 What phases 1 and 2 must already do

So that phase 3 adds sync without rewriting pages:

1. Ids for trips, people and items are made on the phone with `newId()`
2. Items are never deleted by the user, only `state: 'removed'`
3. The server has `rev`, the `?rev=` answer and the `/ops` route from phase 1 (they are the only way items are read and written)
4. Pages never call the API for items. They call `useTrip(tripId)` from `src/sync/`, which gives `{ trip, items, addItem(row), patchItem(id, set) }`. In phases 1–2 it is the simple version: `applyOps` over a queue held in memory, each op sent at once, on failure the op is dropped and an error shown, one fetch when the page opens. Phase 3 replaces the inside, not the pages
5. `patchItem` always sends only the changed fields
6. `auth.tsx` has the `known` state and `propack:user` from the start
7. No `lazy()` pages
8. All `localStorage` keys start with `propack:`; personal ones include the email

### 5.11 Tests for this part

- `tests/sync.test.ts` (pure, no server): `applyOps` (insert, patch, patch of unknown id, order); and the whole sync driven through fakes, which is possible because `createSync({ storage, api, now })` takes its outside world as arguments: ops sent in order and in one request; stops on a network error and resumes; drops `rejected` and `missing` and carries on; a crash between the two writes resends safely; a poll answer older than `minRev` is thrown away; a newer one replaces the copy; 401 keeps the queue; 404 drops the trip
- `tests/api.test.mjs` (section 2.7) also covers the server side: A patches `packed` and B patches `qty` on the same item → both kept, `rev` went up by 2; the same ops sent twice change nothing the second time except `rev`; `?rev=` with the current number returns no items; an op with a fixed field or another family's person is in `rejected`; 51 ops → 400

---

## 6. Screens

Routes in English. Every page has the top bar (`TopBar` from `ui.tsx`) with a back arrow where it makes sense. A bottom `Sheet` is used for everything that edits one thing.

| Route | Screen | What is on it | Empty and error states |
|---|---|---|---|
| `/login` | Log in | Logo, one line about what ProPack is, `LoginForm` (email → 6-digit code) | Wrong or old code: «That code is not right, or it is too old. Try again or ask for a new one». Too many: «Wait a little before asking for a new code». Offline: «You need internet to log in» |
| `/welcome` | Set up the family (first login, no family) | Your name; then a list to add the others: name and Adult / Child / Baby chips; «Done». One line: «Children without a phone are just names on the list» | Cannot finish without your own name. Someone who came through a family link never sees this page |
| `/` | Trips | «New trip» button. «Coming up» and «Earlier» lists: name, dates, «12 of 40 packed» bar. A card for a trip that ended and is not reviewed: «How did it go? One minute» → review. Menu: Family, Settings | No trips: «No trips yet. Make your first list in a minute» and the button. Offline: cached list, «New trip» greyed with «Needs internet» |
| `/new` | New trip | One scrolling page. 1 Type: 7 big chips. 2 Dates: from and to. 3 Who: a chip per person, all on. 4 Extras: Flying, Driving, Swimming, Washing machine, Abroad; Weather: Warm / Mild / Cold (beach starts on Warm, ski on Cold, else Mild). Name, filled in as «Ski trip, 12 Feb». «Make the list» | End before start: «The trip ends before it starts». Nobody chosen: button off. Save fails: «Could not save the trip. Check the internet and try again»; nothing half-made (one transaction) |
| `/trip/:id` | The list | Name, dates, `PackedProgress`, status line (5.8). Chips: Everyone / Mine / one per person / Shared. A section per person and «Shared», items grouped by category, each a `CheckRow`: tap = tick; number shown as «× 3»; small initial of the packer; a «⋯» button opens the item sheet. «Add item» field at the end of each section with suggestions while typing. Below: «You brought this before (3)» and «Maybe (12)», folded, each row with «Add»; «Removed (2)», folded, each with «Put back». Top bar menu: Edit trip, After the trip, Delete trip | Everything packed: green «Everything is packed (40 items)». «Mine» empty: «Nothing is yours to pack yet. Tap ⋯ on an item to take it». Trip gone: «This trip is no longer available» with a link home. Opened offline and never cached: «Open this trip once with internet, then it works offline» |
| item sheet | One item | Name, `QtyStepper`, For (person chips + Shared), Packs (person chips + «Not decided»), category, the reason («You brought this on your last 2 ski trips»), «Always bring» / «Never suggest» (need internet), «Remove» | |
| person sheet | ⋯ on a section header | «Who packs Child C's things?» → sets the packer on all that person's unpacked items | |
| `/trip/:id/review` | After the trip | «Tap what you did not use»: the list items as toggle rows. «Did you miss anything?» add field. «Done» sets `reviewed_at` | Items work offline (through the queue); «Done» needs internet, otherwise the home card simply shows again |
| `/trip/:id/edit` | Edit trip | Name, dates, destination, extras, who is coming. Note: «Changing dates or extras does not change the list». Adding a person adds their suggested items; removing one asks «Remove Child C and their 14 items from this trip?» | Needs internet |
| `/family` | Family | People with age group; add, edit, remove. Who has a login (shown as «Can log in»), with «Remove login». «Invite your partner»: makes the family link, shows it with Share and Copy, «Works until 8 Jan», «Make a new link» (confirm: «The old link stops working»), «Stop link» | Removing a person: «Remove Child C? Their items on all trips are deleted too». Has a login: «Remove their login first». Last login: «You are the only one who can log in. Use Delete everything in Settings instead». Offline: «Needs internet» |
| `/join/:code` | Join | «Adult A invites you to their family on ProPack». Not logged in: `LoginForm`. Logged in: «Who are you?» (2.6), «Join» | Unknown: «This link does not work. Check that you have the whole link». Expired: «This link has expired. Ask for a new one». In another family with trips: «You already have a family in ProPack. Delete it in Settings first» |
| `/settings` | Settings | (Light / dark is a button at the top of every page, owner 2027-01-01) «Install the app» (from `install.ts`: a button on Android, steps on iPhone); «Paste an old list»; «Always and never» (the prefs, each with Remove); «Logged in as …», «Log out»; «Delete everything» (type DELETE to confirm; «This deletes the family, every trip and every login for everyone in it») | |
| `/import` | Paste an old list (phase 2) | Text box («One item per line»), trip type chips, whose list (a person or Shared), then a preview of what was understood with numbers, «Save» | Nothing understood: «Could not find any items. Write one per line» |

«Mine» = items where I am the packer, plus items that are for me and have no packer.

---

## 7. Files

Start by copying the **tracked, non-secret** files of `~/Work/produgnad` listed below (never `.env*`, `node_modules`, `dist`, `backups`, `.wrangler`, `private/`, and nothing from its `supabase/` folder). Copy the Trafikkvakt files on top.

```
propack/
  index.html  package.json  vite.config.ts  tsconfig*.json  wrangler.toml  .dev.vars.example  .gitignore
  migrations/0001_init.sql
  functions/api/[[path]].ts          the one entry point and route table (2.2, 2.4)
  functions/_lib/  auth.ts  db.ts  validate.ts  mail.ts  http.ts
  src/  main.tsx  App.tsx  index.css  sw.template.js
  src/engine/   types.ts  starter.ts  rules.ts  learn.ts  suggest.ts  keys.ts  parse.ts  reasons.ts
  src/sync/     ops.ts  sync.ts  useTrip.ts  useSyncStatus.ts
  src/lib/      api.ts  auth.tsx  errors.ts  format.ts  id.ts  share.ts  theme.ts  install.ts  viewport.ts  types.ts
  src/components/  ui.tsx  Confirm.tsx  Sheet.tsx  LoginForm.tsx  CheckRow.tsx  QtyStepper.tsx  ErrorBoundary.tsx  CopyButton.tsx  Guards.tsx  ItemSheet.tsx
  src/pages/    LoginPage  WelcomePage  HomePage  NewTripPage  TripPage  EditTripPage  ReviewPage  JoinPage  FamilyPage  SettingsPage  ImportPage
  public/       _headers  manifest.webmanifest  cant-start.js  logo.svg  icons/  fonts/
  scripts/      dev.mjs  test-api.mjs  make-sw.mjs  seed.mjs  backup.sh
  tests/        helpers.mjs  api.test.mjs  learning.test.mjs  engine.test.ts  starter.test.ts  parse.test.ts  sync.test.ts  validate.test.ts  auth.test.ts  texts.test.ts
  docs/         plan.md  build.md  backup.md
  CLAUDE.md  README.md  .github/workflows/ci.yml
```

| File | From | Change |
|---|---|---|
| `package.json`, `vite.config.ts`, `tsconfig*.json`, `.gitignore` | ProDugnad | Name `propack`. Remove `@supabase/supabase-js`, `supabase`, `qrcode`; add `wrangler` and `@cloudflare/workers-types` (dev). `vite.config.ts` proxies `/api` to `http://127.0.0.1:8788`. `.gitignore` adds `.dev.vars` and `.wrangler/`. Scripts: `dev` = `node scripts/dev.mjs` (starts Vite and `wrangler pages dev` together), `build` = `tsc -b && vite build && node scripts/make-sw.mjs`, `test` = `node --test tests/*.test.ts`, `test:api` = `node scripts/test-api.mjs`, `db:migrate` = `wrangler d1 migrations apply propack --local`, `seed` = `node scripts/seed.mjs` |
| `wrangler.toml` | PrimeTime's worker (shape only) | `name = "propack"`, `pages_build_output_dir = "dist"`, `compatibility_date`, one `[[d1_databases]]` with `binding = "DB"`, `database_name = "propack"`, `migrations_dir = "migrations"`; `[vars] MAIL_FROM`. The database id is not a secret but is filled in only in phase 4 |
| `index.html` | ProDugnad | `lang="en"`, ProPack texts, no link-preview tags; the «could not start» block in English with its script moved to `public/cant-start.js`; `interactive-widget=resizes-content` in the viewport tag (Trafikkvakt); two `theme-color` tags |
| `public/manifest.webmanifest`, `public/icons/*`, `public/logo.svg`, `public/fonts/*` | ProDugnad | New name, colours, suitcase icon (same glass style, made with `rsvg-convert` as ProDugnad's CLAUDE.md describes). Fonts as they are |
| `public/_headers` | new | 2.5 and 5.9. No `_redirects` needed: Pages serves `index.html` for unknown paths when there is no `404.html` |
| `src/main.tsx` | ProDugnad | Add `applyTheme()` and the service worker registration; drop the `vite:preloadError` part |
| `src/App.tsx` | ProDugnad | New routes, **plain imports instead of `lazy`**, `AuthProvider` → `ConfirmProvider` → router |
| `src/index.css` | ProDugnad + Trafikkvakt | ProDugnad's tokens with the new brand colour, plus Trafikkvakt's `html[data-mode="dark"]` block |
| `src/components/ui.tsx` | ProDugnad | English `aria` texts, suitcase `Logo`, drop `BagIcon` |
| `src/components/Confirm.tsx` | ProDugnad | English defaults («Cancel», «Type … to confirm»); placed with `useVisibleArea()` like Trafikkvakt's `Sheet` |
| `src/components/Sheet.tsx`, `src/lib/viewport.ts` | Trafikkvakt | «Close» in English |
| `src/components/LoginForm.tsx` | ProDugnad | Same two steps and look; calls `api.loginStart` / `api.loginVerify` instead of Supabase; English; exactly 6 digits; fills in `devCode` when present; remembers `{email, sentAt}` (5.7) |
| `src/components/CheckRow.tsx` | ProDugnad `PackingList.tsx` | Only `CheckRow` and `PackedProgress`, English («12 of 40 packed»), a slot for the ⋯ button that does not toggle the row |
| `src/components/QtyStepper.tsx`, `ErrorBoundary.tsx`, `CopyButton.tsx` | ProDugnad | English; in `ErrorBoundary` drop the stale-page branch |
| `src/lib/share.ts` | ProDugnad | Keep `shareText` and `copyText`; drop the templates |
| `src/components/Guards.tsx` | ProDugnad | `RequireLogin` (lets `known` through) and `RequireFamily`; drop `RequireAdmin` |
| `src/lib/auth.tsx` | ProDugnad (the provider shape) | Rewritten around 5.7: the four states, `propack:user`, `me`, family and people from `GET /me` |
| `src/lib/api.ts` | new (replaces `supabase.ts`) | One `call(method, path, body)` with `credentials: 'same-origin'`, turning `{error}` into a thrown `ApiError(status, code)`, plus one small function per route |
| `src/lib/id.ts` | ProDugnad | As is |
| `src/lib/errors.ts` | ProDugnad | Same shape, ProPack's codes in English |
| `src/lib/theme.ts`, `src/lib/install.ts` | Trafikkvakt | Key `propack:mode`; drop the second theme and the `pamelding` branch; ProPack's two bar colours |
| `src/pages/JoinPage.tsx` | ProDugnad's (the flow: preview → login → form → join) | New content (2.6) |
| `src/sw.template.js`, `scripts/make-sw.mjs` | Substitutor `sw.js` (the idea, and the network-first-with-3-seconds part) | 5.9 |
| `functions/*`, `migrations/*`, `src/engine/*`, `src/sync/*`, other pages | new | Sections 2–6. `functions/` may import pure code from `src/` (as ProDugnad's functions do), for example `src/lib/types.ts` |
| `tests/helpers.mjs`, `tests/api.test.mjs` | ProDugnad `rls.test.mjs` and Trafikkvakt `helpers.mjs` (the style: made-up users, `expectError`) | `fetch` with cookies instead of Supabase clients |
| `tests/texts.test.ts` | new | Scans `src/` for JSX text and string literals ending in a full stop, for `alert(`, `confirm(`, `prompt(`, and for labels starting with `+` |
| `scripts/seed.mjs` | ProDugnad (shape only) | Through the local API: a made-up family of four with two finished ski trips |
| `scripts/backup.sh`, `docs/backup.md` | ProDugnad | Phase 4: `npx wrangler d1 export propack --remote --output ~/Backups/propack/<date>.sql`, keep 30 days |
| `.github/workflows/ci.yml` | ProDugnad | `npm ci`, `npm test`, `npm run build`, `npm run test:api`. No Docker |

Not copied: everything about campaigns, orders, products, pictures, emails, receipts, Supabase, Edge Functions, link previews, QR codes, `pageCache.ts`, `ShareBox.tsx`.

---

## 8. Phases

Commands: `npm run dev` (then open the address Vite prints; on a phone, the laptop's Wi-Fi address on port 5173), `npm run db:migrate`, `npm run seed`, `npm test`, `npm run test:api`, `npm run build`. On the laptop the login code is filled in by itself (2.5, development mode). Each phase ends with all tests green, `npm run build` clean, and `CLAUDE.md` updated. Nothing is deployed before phase 4.

At the first step that uses `wrangler`, check the exact flags with `npx wrangler pages dev --help` and `npx wrangler d1 migrations --help`; the commands in this document follow Cloudflare's docs as read on 2027-01-01.

### Phase 1: a useful list for one person

1. Make the project as in section 7; an empty page with the ProPack look on `npm run dev`. `git init`, no remote yet
2. `migrations/0001_init.sql`; `scripts/dev.mjs`; `.dev.vars.example` (`DEV=1`, a dummy `AUTH_SECRET`)
3. `functions/api/[[path]].ts` with the route table and the six steps of 2.2; `http.ts`, `validate.ts`; `auth.ts` + `mail.ts` + the login routes; `tests/auth.test.ts`, `tests/validate.test.ts`
4. `db.ts` and the routes for `me`, household, people, trips, ops
5. `scripts/test-api.mjs`, `tests/helpers.mjs`, `tests/api.test.mjs` with the not-logged-in, login, other-family, no-family, cross-site and delete-everything cases of 2.7, and the ops cases of 5.11
6. `api.ts`, `auth.tsx`, `LoginForm`, `LoginPage`, `Guards`, `WelcomePage`
7. Engine step 1: `types.ts`, `rules.ts` (matching and `ruleQty`), `keys.ts`, `suggest.ts` with empty history; tests 1–4 and 23 of 3.8
8. Write the full starter list (about 200); `starter.test.ts` with the length limits
9. `src/sync/ops.ts` and the simple `useTrip` (5.10 point 4); `applyOps` tests
10. `HomePage`, `NewTripPage` (engine → `POST /trips`)
11. `TripPage`: tick, add, number, remove with undo, «Maybe», «Removed», person chips, item sheet (without packer and always/never)
12. `FamilyPage` (people only), `EditTripPage`, `SettingsPage` (theme, log out, delete everything)
13. `texts.test.ts`; `scripts/seed.mjs`; `CLAUDE.md` and `README.md`

**Done when (owner checks on the laptop, and on a phone over home Wi-Fi):** log in, set up a family of four, make a ski weekend, and the list is one you would actually use: about 15 things per person, no nonsense, a shared part. Tick, add, change a number, remove and undo all work and are still there after a reload. A beach week abroad and a camping trip with a baby look sensible too. `npm run test:api` passes.

### Phase 2: learning

1. `learn.ts` (`countedTrips`, `outcome`, the decision in 3.6, numbers in 3.7), wired into `suggest`; tests 5–24
2. `GET /history` and `POST /prefs`, with their other-family cases
3. `NewTripPage` passes history and prefs; `TripPage` gets «You brought this before», and the reason line in the item sheet (`reasons.ts`)
4. «Always bring» / «Never suggest» in the item sheet; the list in Settings
5. `ReviewPage` and the «How did it go?» card
6. `parse.ts` + `ImportPage`; `parse.test.ts` (bullets, ticks, `3 x socks`, `socks x3`, empty lines, over-long lines cut at 60)
7. `tests/learning.test.mjs` against the local server: make three finished ski trips through the API (one own item added on trips 1 and 2, one starter item removed on trips 2 and 3, one item «missed» on trip 3, one number lowered on trips 2 and 3), read `GET /history`, run `suggest`, and check the fourth list

**Done when:** the three-trips test passes, and by hand with the seed family: the fourth ski list has the own item on it with «You brought this on your last 2 ski trips», the twice-removed item under «Maybe», the missed item on the list, and the lower number. Pasting an old list makes its items show under «You brought this before» on the next trip of that type.

### Phase 3: together

Three parts. Stop for a check after each.

**3a The partner**
1. Routes for invite, join and members; the family-link cases of 2.7
2. `JoinPage`; the login and link parts of `FamilyPage`
3. Packer in the item sheet, the person sheet, «Mine»

*Done when:* the owner's partner opens the family link on their own phone (home Wi-Fi), logs in with a second address, picks themselves and sees the trips; items can be given to each other; after «Make a new link» the old link shows «This link does not work».

**3b Live** (built 2027-01-01; now in `src/sync/sync.ts`)
1. `sync.ts`: `poll()` with the `minRev` rule and its triggers (5.5)

*Done when:* two phones on the same trip show each other's ticks and new items within about 5 seconds.

**3c Offline** (built 2027-01-01, with «Install the app» at the owner's wish. As built: an ended login goes to the login page, which says how many changes wait, instead of a bar on the list; no «Saving…» text, since it would blink at every tick; the service worker saves the page as `/`, because Cloudflare redirects `/index.html`)
1. The queue and caches on `localStorage`, `flush()` with the result table (5.2, 5.3); `sync.test.ts`
2. Status line; the `known` state end to end; log-out rules (5.7)
3. `sw.template.js`, `make-sw.mjs`, the cache lines in `_headers`, registration
4. Offline states on the pages that need internet

*Done when:* on a phone with the trip open, switch on flight mode, tick five things and add one, see «Offline · 6 changes waiting», switch flight mode off, and within seconds the other phone shows them. On the laptop (`npm run build`, then `npx wrangler pages dev`), tick the browser's «Offline» box and reload: the app and the trip still open. `npm run test:api` proves that another family and a logged-out visitor get nothing.

### Phase 4: live

Started 2027-01-01. Owner's answers: only invited people may start a family (Q1), propack.primetime.re (Q2; its DNS is at Cloudflare), propack@primetime.re (Q3). Done: steps 1–3 except the Resend key and the list of addresses, a security review of `functions/` and its fixes (family link stopped when a login is removed, email limits that cannot be reset, one request per login code, IPv6 counted by network, limits on trips and items, only one address answers). Uploaded with `npm run deploy`, not built from GitHub by Cloudflare, so nothing goes live by accident.

The owner does the account steps; Claude gives the commands and values. Needs the answers to Q1–Q3 (section 9).

1. `npx wrangler d1 create propack` (EU location), put the id in `wrangler.toml`, `npx wrangler d1 migrations apply propack --remote`
2. GitHub repo (check once more that it holds no names or keys; it becomes public here or later, the owner decides), Cloudflare Pages project from it with build command `npm run build` and output `dist`
3. Secrets on the Pages project: `AUTH_SECRET` (new random value, never the dev one), `RESEND_API_KEY` (a new key limited to sending). `MAIL_FROM` on the owner's verified Resend domain. **No `DEV` setting**
4. The address (Q2)
5. Live checks: `POST /api/login/start` answers without `devCode`; the email arrives with only a code; the cookie is `__Host-propack` with `Secure` and `HttpOnly`; a request without a cookie gets 401; the security headers are there
6. `scripts/backup.sh` + a nightly timer on the laptop + `docs/backup.md` with restore steps; restore one backup into the local database once
7. README section «Host it yourself»: create the database, set the two secrets and `MAIL_FROM`, deploy
8. Install on both phones; repeat the 3c check on real phones, including opening the installed app in flight mode
9. Use it for one real trip before building more

**Done when:** both phones have ProPack on the home screen, a real trip was packed with it, the app opened without signal at least once, and a backup file exists and was restored once locally.

### Phase 5: weather (built 2027-01-01, at the owner's wish before phase 4)

As built: a search button, not search while typing; 14 days ahead, since later days are often empty; ski always starts on Cold; the rain hint shows on the list and adds all rain jackets at once.

Only after a real trip. Destination search with Open-Meteo's geocoding, `lat` / `lon` kept in the trip's `settings`, and when the trip starts within 16 days, fetch the daily forecast and pre-select Warm / Mild / Cold from the average daily maximum (22 °C or more = warm, 8 °C or less = cold), plus a «Rain is forecast» hint that offers the rain jacket. The user's own choice always wins. Credit line with a link to Open-Meteo in Settings and under the hint. The call goes from the phone straight to Open-Meteo (add its two hosts to `connect-src`); only the destination is sent.

### Later, maybe

A link that shares **one trip** with friends outside the family (2.6); a push signal instead of polling; reminders; bags; copying a trip; notes on items.

---

## 9. Risks and questions

### Risks

| # | Risk | What we do |
|---|---|---|
| R1 | **The login and the access checks are our own code** | Exact spec (2.2–2.6), one entry point, no SQL outside `db.ts`, every route attacked in `api.test.mjs`, the route-coverage check, live checks in phase 4. Ask for `/security-review` on the `functions/` folder before phase 4 |
| R2 | Lists too long or too generic, so nobody trusts them | Length test on the starter list; «Maybe» for the rest; the owner reviews the ski, beach and camping lists by hand in phase 1 before anything else is built |
| R3 | Learning is slow: a family has one or two ski trips a year | «You brought this before» works from the second trip; related trip types; pasting an old list. Do not promise more |
| R4 | Sync bugs that lose ticks | The model in 5.1 is small and pure, with its own tests; one merge rule |
| R5 | The 100 000 requests a day are shared with the owner's other Cloudflare Workers, and polling uses about 900 an hour per open phone | Polling stops when the page is hidden; at the limit the app behaves as offline. If it becomes a habit: poll every 8 seconds, or the push signal in «Later» |
| R6 | Login emails share Resend's free 100 a day with ProDugnad | ProPack stops at 40 a day (2.5). A family needs a handful a year |
| R7 | iPhone clears phone storage after 7 unused days when not installed | Install on the home screen; the server has everything except unsent changes |
| R8 | A family link in the wrong hands shows children's names and when the home is empty | 7-day expiry, «Make a new link», «Stop link», the Family page shows who can log in, logins can be removed |
| R9 | Strangers sign up on the public address | Each family is sealed off; rate limits cap email misuse. See Q1 |
| R10 | A key renamed in the starter list breaks history | Rule in 4.2: never rename or reuse a key; from phase 4 `starter.test.ts` keeps a frozen list of released keys |
| R11 | The backup file holds names and emails | It stays in `~/Backups`, which is already in the encrypted laptop backup; never in the repo |

### Not verified (check when you get there)

- The exact `wrangler pages dev` flags for a local D1 database and for running next to Vite (docs show `--d1 <BINDING>=<ID>`; whether `wrangler.toml` alone is enough was not tried)
- That `insert … select … from json_each(?)` with one large bound value behaves in D1 as in plain SQLite (limits read: 2 MB per value, 100 bound values per statement, 1 000 queries per request on the free plan)
- That `returning` works inside `db.batch` as it does in single statements (the batch docs do not mention it). If not: read the touched rows with one `select` after the batch
- What Cloudflare answers when the account's daily request limit is hit on a Pages Function (for Workers the docs say error 1027). The app treats any failure as offline, so it does not matter which
- Whether Cloudflare now prefers «Workers with static assets» over Pages for new projects. Pages is kept because the owner's other sites deploy that way; moving later is mostly a `wrangler.toml` change
- How an installed iPhone app behaves when the user switches to the mail app for the code (5.7 covers a reload)
- D1 has no stated pausing or deletion for unused databases on the limits and pricing pages; not confirmed beyond those pages
- From the first draft, no longer needed: Supabase's docs now say a paused free project can be restored for one year (an older note said 90 days)

### Questions only the owner can answer

| # | Question | Needed by | Recommendation |
|---|---|---|---|
| Q1 | May anyone who finds the address make their own family, or only people you invite? | Phase 4 | Allow anyone. It needs no extra code, every family is sealed off, and it fits publishing the code. Closing it later is one check in `POST /household` |
| Q2 | Which address? | Phase 4 | The subdomain suggested in `plan.md`, on the domain you already have at Cloudflare |
| Q3 | Which sender address for the login emails, and is it fine that they share Resend's free allowance with ProDugnad? | Phase 4 | `propack@` on the domain already verified in Resend; yes |

---

## 10. Where this differs from `plan.md`, and why

1. **Cloudflare instead of Supabase** (1.2). `plan.md` section 6 and the Supabase rows of its reuse table no longer apply: no Supabase project question, no keep-alive job, no RLS. Login form, auth and the access tests are rewritten instead of copied
2. **Sharing one trip with friends is postponed.** Everything else needs one access rule ("is this my family's?"). One-trip guests need a second rule in every trip and item query, a guest table, guest people and a second kind of link. The owner asked for a very simple database and for sharing with a partner; the family link does that. How to add it later is in 2.6
3. **Four data tables instead of nine.** `household_members` → `people.email`; `trip_people` → a list on the trip; `trip_members` → gone with guests; `household_items` → not stored at all (next point); the link → two columns
4. **Learning is computed, not stored** (D5). Saved counters need "have I counted this trip?" bookkeeping and go wrong when a list is edited afterwards. Cost: making a new trip reads the family's old trips, a few hundred rows
5. **Live updates are polled every 4 seconds, not pushed.** Slower by a few seconds, but it is the same call that repairs things after being offline, so there is one mechanism to get right instead of two
6. **Making a trip needs internet.** `plan.md` says the starter list is a file "so it also works offline". It is a file, but a good list also needs the family's history and must be saved for the partner to see. Offline is for packing, which is where it matters
7. **"The latest change wins" is "the last change to reach the server wins, per field"** (5.4). Per field is better than `plan.md`'s per item; "last to arrive" is weaker than "latest on the clock" in one rare case and much simpler
8. **The learning table had gaps.** Filled in 3.6:
   - "Similar trip" was not defined, and "per trip type" contradicted it. Now: same type for everything strong, related types only for a hint
   - «You brought this last time» is also shown when it was two trips ago, so the section is called «You brought this before», and it stops after being ignored twice
   - Nothing said what wins when an item is both «missed» and later removed twice. Now the newest trips decide
   - "Always" meant two things. The automatic one (3 trip types) can still be pushed to «Maybe» by removing it twice; the chosen one cannot
   - "Change 7 to 5 twice" did not say what happens on a shorter trip. Now a ratio, rounded up
   - Adding something from «Maybe» counts as adding it yourself
9. **One more extra: «Abroad».** Passports, adapter and health card depend on it, not on flying
10. **Warm / Mild / Cold is chosen from phase 1**, because the rules need it. The weather service (now phase 5, optional) only pre-selects it; a 16-day forecast rarely reaches the day you write the list
11. **Phase 3 is split in three** with a check after each. Opening the app with no internet can only be shown on the laptop until there is an https address
12. **Changing a trip's dates or extras does not rewrite the list.** Silently changing numbers someone already adjusted is worse than leaving them
13. **«Delete everything» also deletes the logins**, which Supabase would have kept
14. Left out on purpose: notes on items, bags, reminders, copying a trip, photos, archiving people, admin roles, several families per user, merging duplicate items, treating unticked items as "not brought"
