# Contributing

This guide is for working on Meep's code. You need git and [mise](https://mise.jdx.dev), as in [INSTALL.md](INSTALL.md#requirements), but no Cloudflare account: the dev server runs D1 and R2 locally.

The project's rules, for people and coding agents alike, are in [AGENTS.md](../AGENTS.md). Write code by [CODE.md](CODE.md), and find where it goes and how its parts work together in [ARCHITECTURE.md](ARCHITECTURE.md). Build the UI by [UI.md](UI.md), and write tests by [TESTING.md](TESTING.md). Before opening a pull request, review the change against [REVIEWING.md](REVIEWING.md). To add or update a package, follow [DEPENDENCIES.md](DEPENDENCIES.md). To have a coding agent take an issue to a pull request, use the [`work-issue`](../.agents/skills/work-issue/SKILL.md) skill.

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

Restarting `npm run dev` makes open tabs outdated: they show 「新しいバージョンがあります」 and stop syncing until you press 「更新する」. After recreating the local D1, also clear the browser's site data, since its `seq` is ahead of the new database.

## Tests and checks

The pre-commit hook runs the formatting, lint and type checks. Run the rest yourself before opening a pull request; CI runs them too:

```console
$ npm test               # unit, integration and browser tests (Vitest)
$ npm run db:check       # the migrations match the schema
$ npm run openapi:lint   # the API spec is valid
```

## Releasing

Releases are numbered by [semantic versioning](https://semver.org). Before 1.0, a release may ask self-hosters to do more than the usual [update steps](INSTALL.md#updating), such as resetting a device's data. When one does, say so in its release notes.

Raise the version in a pull request:

```console
$ npm version 0.2.0 --no-git-tag-version   # changes the files only; the tag comes after merging
```

In the same pull request, change the release that [INSTALL.md](INSTALL.md#deploy) checks out to the new one. Then merge it.

On the merged `main`, tag the release and publish it. The notes list the pull requests merged since the previous release:

```console
$ git switch main && git pull
$ git tag v0.2.0
$ git push origin v0.2.0
$ gh release create v0.2.0 --generate-notes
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
