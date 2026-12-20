# Contributing

This guide is for working on Meep's code. You need git and [mise](https://mise.jdx.dev), as in [INSTALL.md](INSTALL.md#requirements), but no Cloudflare account: the dev server runs D1 and R2 locally.

## Development

To run Meep locally:

```console
$ git clone https://github.com/oborodice/meep.git
$ cd meep
$ mise install
$ npm ci
$ cp .dev.vars.example .dev.vars   # then set PASSPHRASE and API_TOKEN in it
$ npm run db:migrate               # creates the tables in the local D1 database
$ npm run dev                      # http://localhost:5173
```

`npm ci` also sets up:

- a pre-commit hook that formats and lints the staged files and runs the type checks (Lefthook)
- headless Chromium for the browser tests (Playwright)

The dev server doesn't run the service worker, so PWA features (install, offline start, Background Sync) don't work there. To try them, run:

```console
$ npm run preview   # builds, then serves at http://localhost:4173
```

The dev server reads [`app.config.local.ts`](INSTALL.md#settings-appconfiglocalts) when it starts, so restart it after changing your settings.

## Tests and checks

The pre-commit hook runs the formatting, lint and type checks. Run the rest yourself before opening a pull request; CI runs them too:

```console
$ npm test               # unit, integration and browser tests (Vitest)
$ npm run db:check       # the migrations match the schema
$ npm run openapi:lint   # the API spec is valid
```

## API spec

[`openapi.yml`](../openapi.yml) is generated from the API's code in `worker/v1/`, and `npm test` fails while it is out of date. After changing the API, regenerate it:

```console
$ npm run openapi
```

When `openapi.yml` changes on `main`, it is published as the [API reference](https://oborodice.github.io/meep/). To preview that page, build it locally into `.api-docs/index.html` (ignored by git):

```console
$ npm run openapi:docs
```
