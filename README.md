# jeep

_One letter before Keep. No bloat, no bugs, all torque._

A simple, card-style notes app (PWA) built on Cloudflare Workers, D1, and R2.

## Getting Started

```console
$ mise install
$ npm install
$ cp .dev.vars.example .dev.vars   # then set your own PASSPHRASE
$ npm run db:migrate
$ npm run dev                      # http://localhost:5173
```

The dev server doesn't run the service worker, so PWA features (install, offline start, Background Sync) don't work there. To try them, run:

```console
$ npm run preview   # builds, then serves at http://localhost:4173
```

## Checks

```console
$ npm test   # unit and integration tests (Vitest)
```

Each commit formats and lints the staged files and runs the type checks (Lefthook, set up by `npm install`).
