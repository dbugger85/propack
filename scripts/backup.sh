#!/usr/bin/env bash
# Nightly backup of the LIVE ProPack database to this computer.
#   scripts/backup.sh            (run by the systemd user timer propack-backup.timer, 23:40)
# Writes ~/Backups/propack/<date>.sql.gz and keeps 30 days. The laptop's own encrypted backup then copies
# ~/Backups onwards. Restore steps: docs/backup.md
set -euo pipefail

cd "$(cd "$(dirname "$0")/.." && pwd)"
DEST="${PROPACK_BACKUP_DIR:-$HOME/Backups/propack}"
WHERE="${PROPACK_BACKUP_FROM:---remote}" # --local for trying it out
DAY="$(date +%F)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
umask 077 # names and emails: readable by this user only
mkdir -p "$DEST"
export WRANGLER_SEND_METRICS=false CI=1

# Login codes and sessions are left out: after a restore everyone just logs in again
node_modules/.bin/wrangler d1 export propack "$WHERE" --skip-confirmation --no-schema \
  --table households --table people --table trips --table items --output "$TMP/data.sql" > "$TMP/log" 2>&1 ||
  { tail -20 "$TMP/log" >&2; exit 1; }

# A file that is not what we think must not take the place of a good one
families=$(grep -c '^INSERT INTO "households"' "$TMP/data.sql" || true)
items=$(grep -c '^INSERT INTO "items"' "$TMP/data.sql" || true)
if [ "$families" -eq 0 ] && [ -z "${PROPACK_BACKUP_EMPTY_OK:-}" ]; then
  echo "No families in the backup, so it was not kept" >&2
  exit 1
fi
gzip -9 -c "$TMP/data.sql" > "$DEST/$DAY.sql.gz.part"
mv "$DEST/$DAY.sql.gz.part" "$DEST/$DAY.sql.gz"
# Only our own dated files, and never the newest ones: a backup that stopped working keeps what it has
find "$DEST" -maxdepth 1 -type f -name '20??-??-??.sql.gz' | sort | head -n -30 | xargs -r rm --

echo "ProPack backup $DAY: $families families, $items items, $(du -h "$DEST/$DAY.sql.gz" | cut -f1) in $DEST"
