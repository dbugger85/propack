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
