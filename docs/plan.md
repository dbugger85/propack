# ProPack (working name): plan

Written 2027-01-01. Status: **phases 1 and 2 built 2027-01-01**

> `build.md` is the detailed plan and wins where the two differ. Most important change: it uses **Cloudflare instead of Supabase**, so section 5 and the Supabase rows in section 4 no longer apply

## 1. The idea

Say what kind of holiday it is and who is coming, and get a packing list that fits. Share it with your partner, split the items, tick them off together. After each trip the app learns what your family really brings.

## 2. How it works for the user

1. **Set up the family once.** Names, and adult / child / baby for each. Children without a phone are just names on the list
2. **New trip.** Four quick choices: type (beach, city, ski, cabin, camping, sports tournament, visiting family), dates, who is coming, and extras (flying, driving, swimming, washing machine there). Destination is optional
3. **Suggested list.** Grouped by person, plus «Shared» (chargers, first aid, passports). Each suggestion can show why it is there: «You brought this on your last 2 ski trips»
4. **Adjust.** Add, remove, change the number. Every change also teaches the app
5. **Share and split.** Send a link by message. Tap an item, or a whole person's list, to give it to someone. «Mine» shows only what you are responsible for
6. **Pack.** Big tick rows, progress bar, both phones updated at once. Works without internet
7. **After the trip.** One minute: tap what you didn't use, add what you missed

**Two different questions per item.** «Who is it for?» (Emma's ski boots) and «who packs it?» (Dad). Keeping them apart is what makes sharing work with children.

## 3. How the suggestions work

Start with simple rules, **not AI**. Rules are free, instant, work offline, and can be explained.

**Starter list:** about 200 common items, each marked with trip types, who it suits, shared or per person, and how many. Example: socks = one per night, at most 7, fewer with a washing machine.

**Learning, per family:**

| What happened | Next similar trip |
|---|---|
| You added an item yourself | Suggested under «You brought this last time» |
| Added on 2 similar trips | On the list automatically |
| Removed, or marked «not used», once | Still on the list |
| Removed or «not used» on 2 similar trips | Moved to «Maybe» |
| Marked «missed it» | On the list automatically from now on |
| «Always bring» or «Never suggest» | Followed, always wins over the rules |

- Learning is per trip type, so ski goggles never appear on a beach trip. Items brought on 3 different trip types become «always»
- Learning is per person: one child's teddy is not suggested for the other
- Numbers are learned too: change 7 T-shirts to 5 twice, and it suggests 5
- **Head start:** paste an old packing list from Notes or a message, one item per line, and the app learns from it on day one

**Weather (phase 4):** Open-Meteo is free without a key for non-commercial apps without adverts, and answers directly to a browser (tested). It needs a credit link and looks at most 16 days ahead, so earlier than that you choose warm / mild / cold yourself.

## 4. What we reuse

| Need | From | How much work |
|---|---|---|
| Project setup (React, TypeScript, Tailwind, Supabase, Cloudflare Pages) | ProDugnad | Copy |
| Login with email code, no password | ProDugnad `LoginForm.tsx`, `auth.tsx` | Copy, new texts |
| Tick rows and «3 of 7 packed» bar | ProDugnad `PackingList.tsx` (`CheckRow`, `PackedProgress`) | Nearly as is |
| Joining through a link | ProDugnad `JoinPage.tsx`, `ShareBox.tsx`, `share.ts` | Adapt |
| Number stepper, in-app dialogs, error page | ProDugnad `QtyStepper.tsx`, `Confirm.tsx`, `ErrorBoundary.tsx` | Copy |
| Access rules per user, and the tests for them | ProDugnad migrations, `rls.test.mjs` | Same pattern, new rules |
| Light/dark theme, bottom sheet, «install app» | Trafikkvakt `theme.ts`, `Sheet.tsx`, `install.ts` | Copy |
| Offline start | Substitutor `sw.js` | Adapt |
| Nightly backup | ProDugnad `scripts/backup.sh` | Adapt |

**New, not in these apps:** the suggestion rules, live updates between two phones, and saving ticks made offline.

## 5. What is stored

- **households**, **household_members** (users who can log in), **people** (everyone you pack for, with or without login)
- **trips** (type, dates, extras, destination) and **trip_people**
- **trip_members**: who can open a trip, so friends can join one trip without seeing the rest
- **trip_items**: name, number, for whom, who packs it, packed or not, where it came from, not used / missed
- **household_items**: what the app has learned
- The starter list is a file in the app, not a table, so it also works offline

**Privacy:** the lists reveal children's names and when a home is empty. So: every table locked to its members, share links with long random codes that can be renewed, age group instead of birth date, and «delete everything» in settings. No real names in the repo.

**Offline:** each tick is saved on the phone first and sent when there is internet. If two people change the same item, the latest change wins. Adding offline works the same way, since the phone makes the item's ID itself.

## 6. Where it runs

Cloudflare Pages with a D1 database, see `build.md` 1.2

## 7. Build order

**Phase 1: a useful list for one person.** Family, new trip, starter list, suggestions, adjust, tick off
*Done when:* a ski weekend for four gives a list you would actually use

**Phase 2: learning.** The table in section 3, after-trip review, paste an old list
*Done when:* a test plays three ski trips and the fourth list has changed as the table says

**Phase 3: together.** Share link, give items to each other, «Mine», live updates, offline
*Done when:* two phones show each other's ticks within seconds, ticks made in flight mode arrive later, and tests prove that outsiders see nothing

**Phase 4: live.** Hosting choice, address, backup, install on phones, weather. Then use it on a real trip before adding more

**Later, maybe:** «items left» reminder the evening before, bags (hand luggage / suitcase), last-minute items (toothbrush, charger), copy a trip, AI for unusual trips

**Not in the first version:** shopping, travel plans, public lists, payment

## 8. Biggest risks

- **Too long lists.** 150 items is worse than none. Aim for about 15 per person and put the rest under «Maybe»
- **Nobody does the after-trip review.** So learning mainly uses what you add and remove; the review is a bonus
- **Offline and live updates together** is the hardest part technically, so it gets its own tests

## 9. Decisions by the owner (2027-01-01)

1. Mainly for the owner's own family; the code may be published (public repo), so no real names, secrets or personal data in it
2. **English only**. No translation layer
3. Name: **ProPack**
4. Everyone who opens a list logs in with an email code
5. Cloudflare instead of Supabase
6. Detailed build plan by Fable: `build.md`
