# AGENTS.md

Project rules that the code and config don't show. For what Meep is, see [README.md](README.md); for setup, commands and checks, [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md); for writing code, [docs/CODE.md](docs/CODE.md); for how the code is laid out, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); for the UI, [docs/UI.md](docs/UI.md); for writing tests, [docs/TESTING.md](docs/TESTING.md); for reviewing a change, [docs/REVIEWING.md](docs/REVIEWING.md); for adding and updating packages, [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md); for deploying, [docs/INSTALL.md](docs/INSTALL.md).

## Secrets

- Leave `.dev.vars` and `.dev.vars.production` unread: they hold the passphrase and API token. The variable names are in `.dev.vars.example`.

## Platform

- Keep the app's JS and CSS small: when a change ships more code, follow [Comparing the app's size](docs/REVIEWING.md#comparing-the-apps-size).

## UI

- Follow [docs/UI.md](docs/UI.md) whenever a change touches what the app shows or how it responds: text, colors, layout, motion, focus, the keyboard or screen readers.

## Hard rules

- `/api/v1` is a promised contract: add to it, but change existing fields or operations only in a new version. `/api/app` changes together with the UI.
- Released migrations are never rewritten, and migrations only add ([Updating](docs/INSTALL.md#updating)).
- Leave remote bindings off: they write production data.
- Raising `DB_VERSION` recreates every store and loses unsent changes. When the code can read the old shape next to the new one, keep the version.
- Keep the names that devices already hold: the cookie `meep_token` (renaming signs every device out), the IndexedDB name `meep` (a new name abandons stored memos and unsent changes) and existing `localStorage` keys.

## Architecture

- Follow [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) whenever a change touches the Worker, D1 or R2, the API, the device's data, sync, the Service Worker, a setting, or where a file goes.

## Dependencies

- Follow [DEPENDENCIES.md](docs/DEPENDENCIES.md) whenever a change touches `package.json` or `mise.toml`: where a package goes, the criteria for adding one, its version and install scripts, and what to leave alone when updating.

## Code

- Follow [docs/CODE.md](docs/CODE.md) whenever a change writes code, comments, test names, scripts, docs or commit messages: which language, what a comment says, and the project's conventions.

## Tests

- Follow [docs/TESTING.md](docs/TESTING.md) whenever a change adds or changes a test, or code that tests cover.

## Commits and pull requests

- One meaning per commit. Every commit passes `npm run check`, `npm run lint` and `npm run format:check` (the pre-commit hook runs them); the tests pass for the pull request as a whole.
- Formatting-only changes go in their own commit. Tests of different levels (unit, integration) or features go in separate commits; a commit that adds a tool carries one test that shows its setup works.
- A bug found by a test is fixed in its own commit, together with the test that shows it.
- Commit messages are one English subject line.
- Changes reach `main` through a pull request and are merged with a merge commit. The maintainer merges; agents stop at the pull request.
- GitHub Actions are pinned to a commit SHA. `actions/checkout` uses `persist-credentials: false`.
