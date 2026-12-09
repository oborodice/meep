# jeep

_One letter before Keep. No bloat, no bugs, all torque._

A simple, card-style notes app (PWA) built on Cloudflare Workers, D1, and R2.

## Getting Started

```console
$ mise install
$ npm install
$ cp .dev.vars.example .dev.vars   # then set your own PASSPHRASE and API_TOKEN (e.g. openssl rand -hex 32)
$ npm run db:migrate
$ npm run dev                      # http://localhost:5173
```

The dev server doesn't run the service worker, so PWA features (install, offline start, Background Sync) don't work there. To try them, run:

```console
$ npm run preview   # builds, then serves at http://localhost:4173
```

## API

Other tools can list memos and move them to the trash through `/api/v1`, sending `API_TOKEN` as a bearer token. The API is described in [`openapi.yml`](openapi.yml) (OpenAPI 3.1), which is generated from the code. After changing the API, regenerate it:

```console
$ npm run openapi
```

## Checks

```console
$ npm test   # unit, integration and browser tests (Vitest)
```

`npm install` also sets up:

- a pre-commit hook that formats and lints the staged files and runs the type checks (Lefthook)
- headless Chromium for the browser tests (Playwright)
