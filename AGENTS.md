# AGENTS.md

Project rules that the code and config don't show. For what Meep is, see [README.md](README.md); for setup, commands and checks, [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md); for how the code is laid out, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); for the UI, [docs/UI.md](docs/UI.md); for writing tests, [docs/TESTING.md](docs/TESTING.md); for reviewing a change, [docs/REVIEWING.md](docs/REVIEWING.md); for adding and updating packages, [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md); for deploying, [docs/INSTALL.md](docs/INSTALL.md).

## Secrets

- Leave `.dev.vars` and `.dev.vars.production` unread: they hold the passphrase and API token. The variable names are in `.dev.vars.example`.

## Platform

- Keep the app's JS and CSS small: when a change ships more code, follow [Comparing the app's size](docs/REVIEWING.md#comparing-the-apps-size).

## Language

- Japanese: code comments, UI text and test names (`describe`, `it`). Write 「サーバ」, not 「サーバー」.
- English: error messages (console, API responses, Zod), README and `docs/`, commit messages, and the text that goes into `openapi.yml` (`summary`, `description`, `.describe`). Don't repeat that text in a Japanese comment.

## Comments

- A comment gives the reason or the deliberate choice that names and types can't.
- Base the numbers the code sets (limits, timeouts, sizes) on measurements, and put new measurements in the PR body rather than in comments.
- Comments and commit messages stand on their own: point only at files in the repository.
- Comments (in tests too) and test names describe a class by what it does, not by its name: a name goes stale when the class changes, and in the app's code Tailwind turns it into CSS (Code).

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

- A procedure that runs the same way every time (commands in a fixed order, values that can be looked up) is a script; AGENTS.md, the skill and `docs/` say when to run it and keep only the steps that need judgment.
  - How: TypeScript run with `node`, so the type check, lint and format cover every script. Its entry is an exported `main`: it takes the argument list, a `Shell` (`scripts/shell.ts`) for the commands it runs and anything else it needs from outside, and returns the exit code. `main` reads the arguments with `readArgs` (`scripts/args.ts`). On `--help` or wrong arguments, `readArgs` returns instead of exiting, and `main` returns what `showUsage` gives for its one usage text: it prints the text and gives the exit code (2 for wrong arguments). The script calls `main` with `process.argv.slice(2)` and `realShell` under `if (import.meta.main)`: comparing `process.argv[1]` with the module's path fails through the skill's symlink (`.claude/skills/`), and the script silently does nothing. Its test passes the fake from `scripts/test/fake-shell.ts` to `main`, once for each form of the arguments (wrong ones too), and to each function that decides something (which way to go, when to stop).
- Each runtime has its own `tsconfig.json`. Keep Node.js types out of `src/` and `shared/`; a test that needs a Node.js feature takes it with a local type, as `src/test/clock.ts` does for `setImmediate`.
- When Oxfmt splits a `.svelte` closing tag (`</button` and `>`), the line is over 100 characters. Shorten it, e.g. by moving the handler into a named function.
- File names: components in PascalCase (`MemoCard.svelte`), other `.ts` files in kebab-case (`save-image.ts`), test files after the file they test (`MemoCard.browser.test.ts`), and `.svelte.ts` for files that use runes. Import `shared/` as `#shared/…`.
- Svelte: `bind:this` to an object or class property only when the property is `$state` (otherwise the dev build warns `binding_property_non_reactive`). In a class that only reads the element, keep it with `{@attach}` and forget it when it's removed (`link-bubble.svelte.ts`).
- Svelte: removing a component also removes its `<svelte:window>` listeners. Check that no other screen relied on them.
- Key handlers that react to Enter, Esc and the like check `isImeKey(e)` (`src/lib/ime.ts`), not `e.isComposing`: in WebKit the key that commits Japanese input has `isComposing` false.
- Detect "near the viewport" with `observeNear` (`src/lib/near.ts`), not a bare `IntersectionObserver`: browser tests run the app in an iframe, which clips `rootMargin`.
- Tailwind reads every word in `src/` outside the tests (see the `@source` lines in `src/app.css`), comments included, and emits CSS for any word that matches a class or a daisyUI component. When CSS grows without a new class, diff the CSS rules to find the word.

## Tests

- Follow [docs/TESTING.md](docs/TESTING.md) whenever a change adds or changes a test, or code that tests cover.

## Commits and pull requests

- One meaning per commit. Every commit passes `npm run check`, `npm run lint` and `npm run format:check` (the pre-commit hook runs them); the tests pass for the pull request as a whole.
- Formatting-only changes go in their own commit. Tests of different levels (unit, integration) or features go in separate commits; a commit that adds a tool carries one test that shows its setup works.
- A bug found by a test is fixed in its own commit, together with the test that shows it.
- Commit messages are one English subject line.
- Changes reach `main` through a pull request and are merged with a merge commit. The maintainer merges; agents stop at the pull request.
- GitHub Actions are pinned to a commit SHA. `actions/checkout` uses `persist-credentials: false`.
