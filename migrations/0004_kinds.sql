-- The family's own kinds of trips, and changes to the built-in ones. JSON:
-- { "<built-in type or uuid>": { name, base, hidden, items: { "<item key>|<who>": { pref, name, category, qty } } } }
-- who: a person's id, * = each person, empty = shared
alter table households add column kinds text not null default '{}';
-- Own kind of trip (uuid). Null = the built-in trip_type. For an own kind, trip_type is what it started from
alter table trips add column kind text;
