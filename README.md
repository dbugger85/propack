# ProPack

A packing list that fits your trip and your family. Pick the kind of trip, the dates and who is coming, and get a list for each person plus one for shared things. After a few trips it knows what your family really brings.

Runs on Cloudflare Pages with one small D1 database. Login is a code by email, no passwords.

## Try it on your own computer

Needs Node 24 or newer.

```sh
npm install
npm run dev
```

Open http://localhost:5173. No email is sent: the login code fills itself in.

## Host it yourself

You need a free Cloudflare account, and a [Resend](https://resend.com) account with a domain of your own for the login emails.

1. `npx wrangler login`, then `npx wrangler d1 create propack`
2. In `wrangler.toml`, put in your `database_id`, your sender (`MAIL_FROM`) and the address the app will have (`HOST`)
3. `npx wrangler pages project create propack --production-branch main`
4. Set the secrets, each with `npx wrangler pages secret put <NAME> --project-name propack`:
   - `AUTH_SECRET`: a long random text, for example from `openssl rand -hex 32`
   - `RESEND_API_KEY`: a key that may only send email
   - `ALLOWED_EMAILS`: who may start a family, with commas between. Others get in with a family link. To let anyone start one, set `SIGNUP` to `open` instead
5. `npm run deploy`, and add your address under the project's Custom domains at Cloudflare

Backup and restore: [docs/backup.md](docs/backup.md)

More about how it works: [docs/build.md](docs/build.md)
