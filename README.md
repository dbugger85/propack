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

More about how it works: [docs/build.md](docs/build.md)
