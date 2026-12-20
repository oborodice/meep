<p align="center">
  <img src="public/icon.svg" width="128" height="128" alt="">
</p>

<h1 align="center">Meep</h1>

_Burns hotter than Keep. No bloat, no bugs, all spark._

A simple, card-style notes app (PWA) that you self-host on Cloudflare Workers, D1, and R2.

## Development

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

## Configuration

- The defaults (the app name, the description, and the name of the Worker, D1 database and R2 bucket created on Cloudflare) are in [`app.config.ts`](app.config.ts).
- To host more than one Meep on the same Cloudflare account, give each a different `resourceName`. Changing it later creates a new Worker, D1 database and R2 bucket; existing data is not moved.
- To change them, create `app.config.local.ts` (ignored by git) and set only what you want to change.
- Settings are read when the dev server starts or the app is built, so restart the dev server after changing them.

## API

- Other tools can list memos and move them to the trash through `/api/v1`.
- Send `API_TOKEN` as a bearer token with every request.
- The API is described in [`openapi.yml`](openapi.yml) (OpenAPI 3.1), generated from the code, and published as a readable page at <https://oborodice.github.io/meep/>. After changing the API, regenerate it:

```console
$ npm run openapi
```

- To preview the published page locally, build it into `.api-docs/index.html`:

```console
$ npm run openapi:docs
```

## Checks

```console
$ npm test   # unit, integration and browser tests (Vitest)
```

`npm install` also sets up:

- a pre-commit hook that formats and lints the staged files and runs the type checks (Lefthook)
- headless Chromium for the browser tests (Playwright)

## License

[MIT](LICENSE)
