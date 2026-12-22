# AGENTS.md

The entry for coding agents. It keeps only the rules that break things when missed on any change; every other project rule is in `docs/`, and each line under [Documents](#documents) says which kind of change calls for which document. For what Meep is, see [README.md](README.md); for deploying, [docs/INSTALL.md](docs/INSTALL.md).

## Secrets

- Leave `.dev.vars` and `.dev.vars.production` unread: they hold the passphrase and API token. The variable names are in `.dev.vars.example`.

## Hard rules

- `/api/v1` is a promised contract: add to it, but change existing fields or operations only in a new version. `/api/app` changes together with the UI.
- Released migrations are never rewritten, and migrations only add ([Updating](docs/INSTALL.md#updating)).
- Leave remote bindings off: they write production data.
- Raising `DB_VERSION` recreates every store and loses unsent changes. When the code can read the old shape next to the new one, keep the version.
- Keep the names that devices already hold: the cookie `meep_token` (renaming signs every device out), the IndexedDB name `meep` (a new name abandons stored memos and unsent changes) and existing `localStorage` keys.
- Agents stop at the pull request; the maintainer merges.

## Documents

- Follow [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) on every change: setup, the commands and checks, and how commits and pull requests are made.
- Follow [docs/CODE.md](docs/CODE.md) whenever a change writes code, comments, test names, scripts, docs or commit messages: which language, what a comment says, and the project's conventions.
- Follow [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) whenever a change touches the Worker, D1 or R2, the API, the device's data, sync, the Service Worker, a setting, or where a file goes.
- Follow [docs/UI.md](docs/UI.md) whenever a change touches what the app shows or how it responds: text, colors, layout, motion, focus, the keyboard or screen readers.
- Follow [docs/TESTING.md](docs/TESTING.md) whenever a change adds or changes a test, or code that tests cover.
- Follow [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md) whenever a change touches `package.json` or `mise.toml`: where a package goes, the criteria for adding one, its version and install scripts, and what to leave alone when updating.
- Before opening a pull request, review the change against [docs/REVIEWING.md](docs/REVIEWING.md). Keep the app's JS and CSS small: when a change ships more code, follow [Comparing the app's size](docs/REVIEWING.md#comparing-the-apps-size).
