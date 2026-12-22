# AGENTS.md

Project rules that the code and config don't show. For what Meep is, see [README.md](README.md); for setup, commands and checks, [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md); for reviewing a change, [docs/REVIEWING.md](docs/REVIEWING.md); for deploying, [docs/INSTALL.md](docs/INSTALL.md).

## Secrets

- Leave `.dev.vars` and `.dev.vars.production` unread: they hold the passphrase and API token. The variable names are in `.dev.vars.example`.

## Platform

- Design within the Cloudflare free plan (Workers, D1, R2), e.g. at most 50 D1 queries per Worker invocation.
- Keep the app's JS and CSS small, without a fixed limit: when a change ships more code, compare the gzip size before and after (`node scripts/bundle-size.ts origin/main` and `node scripts/bundle-size.ts`), and give the reason for the growth in the PR body. Take size cuts only when the code stays as simple: no hand-kept lists, no reliance on a tool's internals, no hand-written code in place of a library.

## Language

- Japanese: code comments, UI text and test names (`describe`, `it`). Write 「サーバ」, not 「サーバー」.
- English: error messages (console, API responses, Zod), README and `docs/`, commit messages, and the text that goes into `openapi.yml` (`summary`, `description`, `.describe`). Don't repeat that text in a Japanese comment.

## Comments

- A comment gives the reason or the deliberate choice that names and types can't.
- Base the numbers the code sets (limits, timeouts, sizes) on measurements, and put new measurements in the PR body rather than in comments.
- Comments and commit messages stand on their own: point only at files in the repository.
- Comments (in tests too) and test names describe a class by what it does, not by its name: a name goes stale when the class changes, and in the app's code Tailwind turns it into CSS (Code).

## UI text

- A notice that is a sentence (errors, sync notices, confirmations, empty screens) ends with 「。」. Buttons, accessible names, tooltips, headings and placeholders don't.
- Use the established words: 「送信」「再送信」「削除」「移動」「確認」「再度」「拡大表示」「縮小」, 「サインイン」「サインアウト」, 「パスフレーズ」, 「未送信」, 「添付」, 「バージョン」, 「全て」.
- Say only what the user needs to act on: no internals (e.g. that an image was resized), no obvious advice.

## UI and accessibility

- A new part looks like the existing parts that do the same job (a layer over the page, a selected frame, a focused field, a small button). If that precedent has a problem of its own, fix it as well, or open an issue when the fix is large.
- Colors: only daisyUI's theme colors (`bg-base-100`, `text-base-content`, `btn-primary`…), so both themes follow. Theme tweaks live in `src/app.css`; change the light and dark ones together. Borders use `border-line` or `border-line-strong`, not `base-300`. Reuse existing colors before adding one.
- Contrast in both themes: text at least 4.5:1, meaningful icons and control borders at least 3:1. Muted text and icons use `text-base-content/70`.
- Red (`text-error`) only when the user must do something; states that fix themselves stay muted. Every red message has the warning icon (`WarningIcon`), so color is never the only signal.
- The brand color (`#2563eb`) is `THEME_COLOR` in `vite.config.ts`, `--color-primary` in both themes in `src/app.css`, and the light in `public/icon.svg` and `public/maskable.svg`; change them together.
- Icons go through `src/lib/ui/Icon.svelte`, stroke width 2, at `md` (20px: top bar, composer, viewer) or `sm` (16px: cards, trash cards, sidebar rows).
- Icon-only buttons use `IconButton`. Their tooltip is the `aria-label` or a shorter part of it. Buttons on a card put the memo in the name (`memo-name.ts`).
- An accessible name starts with the visible words, so voice control can use them. Text only for screen readers spells out symbols (「n枚目（全m枚）」, not 「n/m」).
- Esc closes only the frontmost layer (tooltip, bubble, menu, dialog), not what's behind it. Inside the image viewer, one Esc closes the tooltip and the viewer together.
- Focus never falls to `body`. When the focused element disappears, is hidden or stops working, move focus to the nearest meaningful place, else the screen's heading (`tabindex="-1"`). Leave focus alone if the user already moved it.
- A button that can't be used for a while (after pressing, while switching) gets `aria-disabled` and does nothing (`IconButton`'s `inactive`), so focus stays on it. While waiting, add `aria-busy` and a spinner (`busy`, `BusyLabel`).
- Content shifts only as the immediate result of what the user just did there. Notices that come and go by themselves (sync, 「未送信」, timeouts) must not push content.
- Live regions stay mounted and only their content changes (`LiveRegion`): urgent notices in `role="alert"`, others in `role="status"`. Keep changing values, such as a character count, outside the region. When an action removes the pressed button, announce the result (`Announcer.svelte`).
- Honor `prefers-reduced-motion`: `prefersReducedMotion` from `svelte/motion` in code, `motion-safe:` in CSS.
- Tell mouse-first devices apart only by `(pointer: fine)` (`hasFinePointer`), not by width or user agent.
- Format dates with `Intl.DateTimeFormat` and `LOCALE` from `shared/locale.ts`, not the device's language.
- Render memo bodies as text, never as HTML. Leave `maxlength` off the memo body: the browser would silently cut pasted text.
- The font sizes of `.input`, `.textarea` (16px) and text `.btn-sm` (14px) are set in `src/app.css` outside any layer, so a `text-*` class on the element has no effect.
- Tailwind's `ease-out` is a different curve from CSS `ease-out`. Motion that runs alongside daisyUI's uses `ease-[ease-out]`.

## Server

- Write D1 queries with Drizzle. Inside `sql`, values go through `${}` and column and table names come from the schema objects; outside input never reaches `sql.raw`.
- Every write to synced data (memos, categories) goes through `withNextSeq` (`worker/seq.ts`), so the `seq` increase and the write share one D1 batch.
- Error responses are `{ "error": "…" }`. The details of a 400 go to `console.warn` through `invalidRequest` (`worker/validate.ts`), not into the response. Logs never contain submitted values (passphrase, memo bodies).
- The client drops a queued change only on 400. It keeps it on 401 and 409 until the user signs in or updates, and resends on any other status. Return 400 only for input that can never succeed, and cap inputs so oversized ones get 400, not a 500 that blocks the queue.
- Writes are idempotent: the same request sent again (the outbox and Background Sync may resend) gives the same result.
- Clear a cookie with the same attributes it was set with; a different `Path` leaves the old one.
- `/api/v1` is a promised contract: add to it, but change existing fields or operations only in a new version. `/api/app` changes together with the UI.
- Change tables in `worker/schema.ts` and generate the migration with `npm run db:generate`; leave the generated SQL as it is. Data-only changes go in `npm run db:generate -- --custom --name <name>`. Released migrations are never rewritten, and migrations only add ([Updating](docs/INSTALL.md#updating)).
- Keep Zod, Hono and Drizzle out of client code. Validation stays separate on each side; only limits and small checks are shared through `shared/` (e.g. `MAX_BODY_LENGTH`, `isValidCategoryName`).
- `worker/app/`, `worker/v1/` and the scheduled jobs use the shared base and never import from each other.
- Local D1:
  - Keep the `counters` row when emptying tables.
  - Add test memos with `PATCH`, not hand-written `INSERT`s, whose `seq` collides.
  - Delete test devices only with `user_agent LIKE '%HeadlessChrome%'` or `'curl/%'`; a version match also signs out the real browser.
  - Leave remote bindings off: they write production data.

## Client data and sync

- The UI reads and writes only local data (IndexedDB) through the memo and category stores, and every change goes through the outbox. No online/offline branches, no direct server calls from components.
- One entry point each: IndexedDB only in `shared/db.ts` (apart from the existence check in `storage-usable.ts`), the network only in `shared/api.ts`, page reloads only through `reloadPage` (`src/lib/reload.ts`).
- Raising `DB_VERSION` recreates every store and loses unsent changes. When the code can read the old shape next to the new one, keep the version.
- Store image data in IndexedDB as bytes and a type, not as a `Blob` (Safari's private browsing can't store Blobs). Read anything asynchronous before opening the transaction.
- Keep the names that devices already hold: the cookie `meep_token` (renaming signs every device out), the IndexedDB name `meep` (a new name abandons stored memos and unsent changes) and existing `localStorage` keys.
- Images live on the device only in IndexedDB: image responses stay `Cache-Control: private, no-store`, and the Service Worker never caches `/api/`.
- Every attached image is redrawn through a canvas before upload (`resize.ts`), which strips EXIF such as location; small images too. Image limits live in `shared/image.ts`.
- Which category a memo is in is decided only by `categoryOf` and `inCategory` (`shared/memo.ts`), in the UI and in `/api/v1`: a memo whose category was deleted counts as uncategorized.
- Old and new versions run side by side in different tabs during an update. When the message format of a `BroadcastChannel` (`meep-memos`, `meep-categories`, `meep-db-delete-failed`) changes, rename the channel. Keep shared lock names such as `meep-send`.
- Tell other tabs about a change only after the write has succeeded: a tab that finds the row missing removes it from the screen.
- `localStorage` may throw when the browser blocks storage; catch it. Keys that stay start with `meep:` and hold small strings only.
- The Service Worker never calls `skipWaiting` on its own; a new version takes over only when the user presses 「更新する」.

## Dependencies

- Libraries shipped in the app, Service Worker or Worker go in `dependencies`, build and dev tools in `devDependencies`, so `package.json` shows what reaches production.
- Add a package, to `dependencies` or `devDependencies`, only when it meets all of these (`node scripts/package-facts.ts <name>` looks up what it can), and give the reasons in the PR body:
  - It is maintained and likely to stay so: a release or answered issues within the last year, and `npm view <name> deprecated` empty.
  - Its license fits this MIT project (MIT, ISC, BSD, Apache-2.0); check its dependencies' too.
  - Its interface is small, and it brings little the code won't use.
  - It is modern: when code imports it, ES modules and its own TypeScript types; in what ships, no polyfills for old browsers.
  - The code is simpler or shorter with it than without it.
- Add the newest version that has been out as long as the Dependabot cooldown (`cooldown.default-days` in `.github/dependabot.yml`), so a new package waits as long as an update would; only a security fix may be newer. `package-facts.ts` prints it as `to install`. Pin it exactly: npm saves the exact version (`save-exact` in `.npmrc`), and a GitHub Action is pinned to the commit SHA of that release.
- A new package with an install script prints a warning. Decide at once with `npm install-scripts approve` or `deny`, and commit the `package.json` change. The approval for `lefthook` is pinned to its version: after Dependabot raises it, review the script and approve again.
- Leave `npm audit fix --force` and `overrides` alone: the remaining advisories are in build-only tools and wait for their parents to update (`npm audit fix --force` would downgrade `vite-plugin-pwa`).
- Keep `workbox-*` at the version of the `workbox-build` that `vite-plugin-pwa` uses, and raise them together.
- `mise.toml` versions are raised by hand; Dependabot doesn't cover them.

## Code

- A procedure that runs the same way every time (commands in a fixed order, values that can be looked up) is a script; AGENTS.md, the skill and `docs/` say when to run it and keep only the steps that need judgment.
  - Where: `.agents/skills/work-issue/scripts/` only for what relies on the work-issue skill's own steps and worktree lock (`setup-worktree`, `publish`, `squash`, `read-record`); `scripts/` for anything else anyone working on the project uses. `scripts/` never imports from the skill.
  - How: TypeScript run with `node`, so the type check, lint and format cover every script. Its entry is an exported `main`: it takes the argument list, a `Shell` (`scripts/shell.ts`) for the commands it runs and anything else it needs from outside, and returns the exit code. `main` reads the arguments with `readArgs` (`scripts/args.ts`). On `--help` or wrong arguments, `readArgs` returns instead of exiting, and `main` returns what `showUsage` gives for its one usage text: it prints the text and gives the exit code (2 for wrong arguments). The script calls `main` with `process.argv.slice(2)` and `realShell` under `if (import.meta.main)`: comparing `process.argv[1]` with the module's path fails through the skill's symlink (`.claude/skills/`), and the script silently does nothing. Its test passes the fake from `scripts/test/fake-shell.ts` to `main`, once for each form of the arguments (wrong ones too), and to each function that decides something (which way to go, when to stop).
- Each runtime has its own `tsconfig.json`. Keep Node.js types out of `src/` and `shared/`; a test that needs a Node.js feature takes it with a local type, as `src/test/clock.ts` does for `setImmediate`.
- When Oxfmt splits a `.svelte` closing tag (`</button` and `>`), the line is over 100 characters. Shorten it, e.g. by moving the handler into a named function.
- File names: components in PascalCase (`MemoCard.svelte`), other `.ts` files in kebab-case (`save-image.ts`), test files after the file they test (`MemoCard.browser.test.ts`), and `.svelte.ts` for files that use runes. Import `shared/` as `#shared/…`.
- Svelte: `bind:this` to an object or class property only when the property is `$state` (otherwise the dev build warns `binding_property_non_reactive`). In a class that only reads the element, keep it with `{@attach}` and forget it when it's removed (`link-bubble.svelte.ts`).
- Svelte: removing a component also removes its `<svelte:window>` listeners. Check that no other screen relied on them.
- Key handlers that react to Enter, Esc and the like check `isImeKey(e)` (`src/lib/ime.ts`), not `e.isComposing`: in WebKit the key that commits Japanese input has `isComposing` false.
- Detect "near the viewport" with `observeNear` (`src/lib/near.ts`), not a bare `IntersectionObserver`: browser tests run the app in an iframe, which clips `rootMargin`.
- Tailwind reads every word in `src/` outside the tests (see the `@source` lines in `src/app.css`), comments included, and emits CSS for any word that matches a class or a daisyUI component. When CSS grows without a new class, diff the CSS rules to find the word.
- `app.config.ts` holds only what self-hosters may change (names, resources). App behavior, such as the trash's 30 days, stays in the code, and so do the `openapi.yml` title 「Meep API」 and the hidden sign-in username `meep` (changing it stops saved passphrases from filling in). Restart the dev server after adding a `define`.

## Tests

### Any test

- Every module that decides something gets its own test file, written when the module is added or extracted. When code moves into a shared part, its tests move with it. Files with only types, constants or tables get none, and neither do test helpers (`src/test/`, `shared/test/`, `worker/test/`, `scripts/test/`): keep helpers simple enough to be right by reading.
- Test behavior, not how it's built. Drive and check the code only through what it offers to the outside: the screen, the API, or what a module exports for its callers. Export no function only for a test, read no internal state, and check no class names, storage keys, call counts or `style` values. Measure what shows (colors, sizes, results). Contracts between parts may be checked (`data-memo-id`, stored values the next version reads).
- Fake only the boundaries to the outside (the network, IndexedDB, files, the clock, the URL, and browser features such as layout, canvas, Service Workers and WebAssembly), modules that place elements in the page, and modules that move focus or change the screen in a part the test doesn't render (the card list's focus, in a single card's test). The project's own entry points to the outside count as boundaries: `shared/api.ts`, `shared/db.ts`, the stores (memos, categories, session, sync status), `hasFinePointer`, `reloadPage`, the route through `src/test/fake-route.svelte.ts`, and, in a script, `Shell` (`scripts/shell.ts`). A caller's test then checks only the wiring: what it hands to the fake, and what it does with the answer.
- Every new test fails when the code it covers is broken. Check it with `node scripts/break-check.ts` in a copy of the project, such as a worktree, since a running dev server reloads the broken file. It puts the file back afterwards, and refuses a break that doesn't parse: such a file is skipped, not failed.
- A test leaves the page as it found it. Browser tests reset `localStorage`, `data-theme`, the viewport and the mouse after each test (`src/test/browser-setup.ts`); undo anything else a test sets on `<html>` or `<body>`.
- Test the current behavior only. A test that only checks that something removed is gone is left out.
- A behavior that may be unwanted gets no test until it's decided. If it stays, test it as a rule and give the reason in a comment.
- Take limits and durations from the code's constants (`shared/time.ts` for units), not copied numbers.
- Wait for what you're waiting for, not a fixed time: `animationsDone`, `quietPeriod`, `nextFrame`, `queuedDone` in browser tests; a state such as `navigator.locks.query()`'s `pending` for "hasn't happened yet". Write a duration only when the length itself matters (e.g. swipe speed).
- Fail a blocked wait as soon as it's blocked (e.g. reject on `blocked`), not by timeout.
- To test that code waits for something, use a fake that finishes only when the test releases it (`gate` in `src/test/gate.ts`, always opened by the end), and check the state before releasing it.
- Test sending with values that all differ from the defaults, so a dropped field can't pass.
- Vitest restores spies and stubbed globals after each test (`restoreMocks`, `unstubGlobals`); leave that to it, and give a new project `extends: true`. It doesn't undo a `mockImplementation` set during a test on a `vi.fn` or a `vi.mock(…, { spy: true })` mock: reset those with `mockReset` in `onTestFinished`, or in `afterEach` when every test sets one. Setting the mock's value again in `beforeEach` also works.
- Silence expected console errors with `silenceErrors` (`shared/test/console.ts`).
- Tests that use real `navigator.locks` name them through `testLocks` (`shared/test/locks.ts`), since locks outlive a test.
- To check that a value reaches the UI (is `$state`), watch it with `src/test/watch.svelte.ts` and call `flushSync()` after each change.
- Compare `Blob`s by their contents (`text()`); `toEqual` passes for any two.
- Pass a time zone to date formatting in tests (`formatMemoTime(time, "Asia/Tokyo")`).

### Node.js tests

- Fake time with `useFakeClock` (`src/test/clock.ts`), not plain `vi.useFakeTimers()`: fake-indexeddb runs on `setImmediate`, which must stay real.
- Stub only the globals needed with `vi.stubGlobal` instead of adding happy-dom.
- Simulate IndexedDB write failures with `failNextWrite` or `failWrites` (`shared/test/memos.ts`), which abort the transaction, not with a value that can't be stored.

### Browser tests

- Animations play at 10× speed; a test that watches an animation midway wraps itself in `normalSpeedAnimations` (`src/test/chromium.ts`).
- The route is faked (`src/test/fake-route.svelte.ts`). Tests that touch `history` use `markHistory` (`src/test/history.ts`).
- The focus guard fails a test whose focus falls to `body`. When a dialog returns focus to an opener outside the rendered component, use `focusStandIn()` (`src/test/stand-in.ts`). `allowFocusLoss()` is only for tests that drop focus on purpose, with the reason in a comment.
- A Svelte warning (`[svelte] …` in the console) fails the test that printed it, hooks included. Fix its cause; where a warning is expected, silence it in that test with `vi.spyOn(console, "warn")` and give the reason in a comment.
- `src/test/browser-setup.ts` unmounts what a test rendered before the test file's `afterEach` runs, so leave unmounting out of `afterEach`: a second `unmount()` warns `lifecycle_double_unmount`.
- Measuring tests use a font size and line height unlike the page defaults (`measuredTextarea`, `measure`) and place the target in a container shaped like the app's, so a missing offset can't pass by chance.
- Elements that tests create are styled with `style`: classes written only in tests aren't in the CSS.
- Compare borders with `lineColor` and `hasSelectedFrame` (`src/test/color.ts`) instead of retyping the color formula. Change the viewport with `setViewport`.
- Pass SVG children through a small test component (like `src/test/IconWithLine.svelte`), not `createRawSnippet`, which makes HTML elements.
- Fakes of a module are typed `satisfies Partial<typeof real>`, so they break when the real one changes.
- `toHaveTextContent` matches the whole text; use `toMatchTextContent` for a part.
- Playwright treats `aria-disabled` buttons as not clickable: press them with `click({ force: true })`, and read `disabled` itself, since `toBeEnabled` and `toBeDisabled` look at `aria-disabled`.
- Modifier clicks use Shift: on macOS, Control-click becomes a right-click.
- The open list of a select doesn't open in headless Chromium; check its look by hand.

### Server tests

- Server integration tests in one file share a D1 database: create memos with new IDs and check `seq` relative to a value read in the test.
- Test the scheduled jobs by calling `scheduled` from `worker/index.ts` with `createScheduledController`; `exports.default.scheduled` passes a `Date` that D1 rejects.
- Type byte bodies sent with `fetch` as `Uint8Array<ArrayBuffer>`; a plain `Uint8Array` shows an editor error that `npm run check` doesn't.

## Commits and pull requests

- One meaning per commit. Every commit passes `npm run check`, `npm run lint` and `npm run format:check` (the pre-commit hook runs them); the tests pass for the pull request as a whole.
- Formatting-only changes go in their own commit. Tests of different levels (unit, integration) or features go in separate commits; a commit that adds a tool carries one test that shows its setup works.
- A bug found by a test is fixed in its own commit, together with the test that shows it.
- Commit messages are one English subject line.
- Changes reach `main` through a pull request and are merged with a merge commit. The maintainer merges; agents stop at the pull request.
- GitHub Actions are pinned to a commit SHA. `actions/checkout` uses `persist-credentials: false`.
