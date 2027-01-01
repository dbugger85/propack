# Backup and restore

`scripts/backup.sh` saves the live database as `~/Backups/propack/<date>.sql.gz`, one file a day for 30 days. It holds families, people, trips and items. Login codes and sessions are left out on purpose: after a restore everyone logs in again.

Cloudflare also keeps its own history of the database («Time Travel», at least 7 days): `npx wrangler d1 time-travel info propack`. Use that first when something was deleted by mistake a moment ago.

## Look at a backup, or test it

```sh
scripts/restore-local.sh ~/Backups/propack/2027-01-01.sql.gz
```

This puts the backup into a new, separate database on the laptop, and says how many families, trips and items it holds. It never touches the live database or the one `npm run dev` uses.

## Put a backup back on the live site

Only when the live database is lost or ruined. Make a new database instead of writing over the old one:

1. `npx wrangler d1 create propack-restored --jurisdiction eu`
2. Put its name and id in `wrangler.toml` (`database_name`, `database_id`)
3. `npx wrangler d1 migrations apply propack-restored --remote`
4. `gunzip -k <file>.sql.gz`, then `npx wrangler d1 execute propack-restored --remote --file <file>.sql`
5. `npm run deploy`

Delete the unpacked `.sql` file afterwards: it holds names and email addresses.

## The nightly timer

`~/.config/systemd/user/propack-backup.timer` runs it at 23:40, or when the laptop is next on. `systemctl --user status propack-backup` shows the last run.
