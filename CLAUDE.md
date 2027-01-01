# ProPack – notes for Claude

Family packing lists: pick the kind of trip and who is coming, get a list that fits, tick it off. It learns from past trips, and a partner shares the list. Phone first, English only.

**Status:** phases 1, 2 and 3 (list, learning, partner, live updates, offline, installable) and the weather forecast built 2027-01-01 (laptop only). Public repo `dbugger85/propack`. Phase 4 (going live at propack.primetime.re, login emails from propack@primetime.re) started 2027-01-01: EU database and Pages project `propack` made, security review done and its findings fixed, uploaded with all secrets set. Left (first real login, phones, nightly backup timer): see `docs/build.md` phase 4. Read `docs/build.md` (the plan; wins over `docs/plan.md`) before larger changes, build one phase at a time and stop for the owner's check.

**Owner:** a beginner who builds with Claude. Explain in plain language. Ask before creating accounts or databases, deploying, committing or pushing.

## Commands
`npm run dev` (app on http://localhost:5173, also on the home Wi-Fi; makes `.dev.vars` and the local database by itself; the login code fills itself in), `npm run seed` (while dev runs: made-up family, log in as seed@example.com), `npm test` (rules, texts), `npm run test:api` (server and break-in tests), `npm run build`, `npm run e2e` (real browser against the build, screenshots in `tests/screenshots/`; one part: `npm run e2e offline`), `npm run lint`.

## Rules
- Never `alert`/`confirm`/`prompt`: `useConfirm()` or `Sheet`. No full stop after the last sentence of any text on screen. No «+» before button labels. `tests/texts.test.ts` checks these
- The repo may become public: no real names, addresses, ids or keys. Tests use «Adult A» and `@example.com`
- Light/dark is the button at the top of every page (`ThemeButton`), not a setting (owner's choice)
- Touch targets at least 44 px. Colours are tokens in `src/index.css` (light, and `html[data-mode="dark"]`)

## Where things are
- `functions/api/[[path]].ts`: the only way in to the server. Checks route, same site, login, family, in that order. `functions/_lib/routes.ts` has every route, `auth.ts` the login, `validate.ts` all input checks
- **Access rule:** all SQL about a family is in `functions/_lib/db.ts` and every function takes `householdId` and uses it in the `where`. A new route must get an «another family» case in `tests/api.test.mjs`, or that test fails
- Live: `npm run deploy` (tests, build, database changes, upload). Pushing to GitHub does not put anything live. A change in secrets needs a new deploy. The server part answers only on `HOST`, so old deployments are dead. Who may start a family: secret `ALLOWED_EMAILS` (closed when missing); partners get in with the family link
- Each «send me a code» is its own request with its own tries, so a stranger cannot spoil someone's code. An address that may not log in gets the same answer, but nothing is stored or sent
- Taking a person's login away also stops the family link
- Two kinds of links, never mixed: the family link (`/join/:code`, Family page) lets someone into this family; a friend link (`/friend/:code`, Settings, `friend_invites`) lets someone start a separate family. Friend links work once, for 7 days, are made only by people in `ALLOWED_EMAILS`, and only a hash is stored
- Login codes are made to expire, never deleted early: the limits (per address, network, day) count the rows
- `src/engine/`: pure suggestion rules and the starter list (`starter.ts`). Never rename or reuse a starter key. `tests/starter.test.ts` keeps lists short: move things to `maybe(...)` rather than raising the limits
- Learning (`src/engine/learn.ts`) is worked out from finished trips each time a list is made, never saved as counters. Only «Always bring» / «Never suggest» are saved (`households.prefs`). `/history` leaves out untouched «Maybe» items on purpose: they teach nothing
- Items added in the review («missed») have `origin: 'review'` and are not counted or shown on the trip's list. Pasted old lists are trips with `imported = 1`, shown under Settings only
- Weather (`src/lib/weather.ts`, `components/Weather.tsx`): the phone asks Open-Meteo directly, no key, only place and dates are sent, only after «Get the weather forecast» is tapped. Needs the credit link, and its two hosts in `public/_headers`. Free for non-commercial use only. The user's own Warm/Mild/Cold wins; ski is always Cold to start with. Browser tests use a made-up service; `LIVE_WEATHER=1` asks the real one
- The family link (`/join/:code`) changes nothing until «Join» is tapped, because chat apps open links by themselves
- `src/sync/`: the only code that reads or writes a trip's items. Pages use `useTrip()`. The screen shows `applyOps(server copy, changes not confirmed)`. Items are never deleted, only `state: 'removed'`
- `src/sync/sync.ts` (no browser code; `tests/sync.test.ts` drives it with a fake server, store and clock): a change is stored on the phone first and leaves the queue only when the server has it. Asks for news every 4 s while a trip is on screen. After our own save, `rev` moves on only when nobody else's change lies in between; never simply take the server's number, or a partner's change is lost
- Pages show the phone's saved copy first. After changing a trip itself (not its items), call `listChanged()` and, if it stays on screen, `reload()`, or the old version flashes up
- Stored on the phone: `propack:<email>:…` through `src/lib/saved.ts` (raise `V` when a shape changes). Logging out, another user or another family clears it. An answer that is not from our own server (hotel Wi-Fi page) counts as «offline», never as «deleted» (`api.ts`)
- Offline copy of the app: `src/sw.template.js`, filled in by `scripts/make-sw.mjs` in `npm run build`. Never touches `/api`. Not in `npm run dev`: while dev runs, the built app is on http://localhost:8788. Browser tests block it unless `newPhone({ offlineCopy: true })`
- Installing: `src/lib/install.ts`, `InstallCard` (front page, can be put away; Settings). Needs https or localhost
- No `lazy()` pages (the offline copy must hold the whole app). Files used by both node tests and the app import with `.ts` endings
- Icons: `public/icons/icon.svg` (rounded) and `icon-square.svg`, PNGs made with `rsvg-convert` as in ProDugnad; the small `public/logo.svg` is a simpler drawing
- `wrangler pages dev` ignores `--env-file`; `scripts/local.mjs` passes settings with `-b`
