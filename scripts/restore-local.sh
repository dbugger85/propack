#!/usr/bin/env bash
# Puts a backup into a new database in a temporary folder and counts what is in it (docs/backup.md)
set -euo pipefail
FILE="$(realpath "${1:?Give the backup file, for example ~/Backups/propack/2027-01-01.sql.gz}")"
cd "$(cd "$(dirname "$0")/.." && pwd)"
STATE="$(mktemp -d)"
trap 'rm -rf "$STATE"' EXIT
umask 077
export WRANGLER_SEND_METRICS=false CI=1
W=node_modules/.bin/wrangler
gunzip -c "$FILE" > "$STATE/data.sql"
$W d1 migrations apply propack --local --persist-to "$STATE/db" > "$STATE/log" 2>&1 || { tail -20 "$STATE/log" >&2; exit 1; }
$W d1 execute propack --local --persist-to "$STATE/db" --file "$STATE/data.sql" > "$STATE/log" 2>&1 || { tail -20 "$STATE/log" >&2; exit 1; }
$W d1 execute propack --local --persist-to "$STATE/db" --json --command \
  "select (select count(*) from households) as families, (select count(*) from people) as people, (select count(*) from trips) as trips, (select count(*) from items) as items" |
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s)[0].results[0];console.log(`The backup works: ${r.families} families, ${r.people} people, ${r.trips} trips, ${r.items} items`)})'
