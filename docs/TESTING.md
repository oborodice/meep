# Testing

These rules apply to every test you add or change. To review a change's tests as a whole, see [Tests](REVIEWING.md#tests) in REVIEWING.md.

## Test levels

`npm test` runs every test with Vitest, in projects that the file name chooses (`vitest.config.ts`):

- `*.test.ts`, in any folder (project `unit`): runs in Node.js. For code that decides from its inputs alone, without storage, the network or drawing the page.
- `*.svelte.test.ts`, in `src/` (project `unit-svelte`): runs in Node.js, with Svelte built for the browser. Unit tests of files that use runes (`*.svelte.ts`).
- `*.browser.test.ts`, in `src/` (project `browser`): runs in headless Chromium through Playwright, with the app's CSS. For components, and for code that measures the page or needs a browser feature.
- `*.integration.test.ts`, in `shared/` and `src/` (project `device`): runs in Node.js, with IndexedDB from fake-indexeddb. For code that reads or writes the device's data, such as the stores, the outbox and sending.
- `*.integration.test.ts`, in `worker/` (project `worker`): runs the Worker in a local workerd, with the bindings of `cloudflare.config.ts` and a D1 of its own for each test file, migrated first. For the API and the scheduled jobs.
- `*.browser.test.ts`, in `.agents/` (project `scripts-browser`): runs in Node.js and starts a Chromium of its own with Playwright, never at the same time as the other projects. For the functions of a script that run in a page.

Write each behavior at the lowest level that can show it: a unit test when the code decides from its inputs, an integration test when the behavior lies in what is stored, a browser test when it lies in what the page shows.

## Any test

### What to test

- Every module that decides something gets its own test file, written when the module is added or extracted. When code moves into a shared part, its tests move with it. Files with only types, constants or tables get none, and neither do test helpers (`src/test/`, `shared/test/`, `worker/test/`, `scripts/test/`): keep helpers simple enough to be right by reading.
- Test behavior, not how it's built. Drive and check the code only through what it offers to the outside: the screen, the API, or what a module exports for its callers. Export no function only for a test, read no internal state, and check no class names, storage keys, call counts or `style` values. Measure what shows (colors, sizes, results). Contracts between parts may be checked (`data-memo-id`, stored values the next version reads).
- Every new test fails when the code it covers is broken. Check it as [Checking that a test catches a break](#checking-that-a-test-catches-a-break) describes.
- Test the current behavior only. A test that only checks that something removed is gone is left out.
- A behavior that may be unwanted gets no test until it's decided. If it stays, test it as a rule and give the reason in a comment.

### What to fake

- Fake only the boundaries to the outside (the network, IndexedDB, files, the clock, the URL, and browser features such as layout, canvas, Service Workers and WebAssembly), modules that place elements in the page, and modules that move focus or change the screen in a part the test doesn't render (the card list's focus, in a single card's test).
- The project's own entry points to the outside count as boundaries: `shared/api.ts`, `shared/db.ts`, the stores (memos, categories, half-written memos, session, sync status), `hasFinePointer`, `reloadPage`, the route through `src/test/fake-route.svelte.ts`, and, in a script, `Shell` (`scripts/shell.ts`).
- A caller's test then checks only the wiring: what it hands to the fake, and what it does with the answer.

### Waiting

- Wait for what you're waiting for, not a fixed time: `animationsDone`, `quietPeriod`, `nextFrame`, `queuedDone` in browser tests; a state such as `navigator.locks.query()`'s `pending` for "hasn't happened yet". Write a duration only when the length itself matters (e.g. swipe speed).
- Fail a blocked wait as soon as it's blocked (e.g. reject on `blocked`), not by timeout.
- To test that code waits for something, use a fake that finishes only when the test releases it (`gate` in `src/test/gate.ts`, always opened by the end), and check the state before releasing it.

### Values and comparisons

- Take limits and durations from the code's constants (`shared/time.ts` for units), not copied numbers.
- What a test prepares differs from the result it expects and from the defaults, so doing nothing can't pass, nor can a field that is dropped when sending. A test that something stays as it is is the exception.
- To check that a value reaches the UI (is `$state`), watch it with `src/test/watch.svelte.ts` and call `flushSync()` after each change.
- Compare `Blob`s by their contents (`text()`) and `DOMRect`s by their `toJSON()`. `toEqual` compares own properties, and these types keep their values behind methods and getters, so it passes for different ones too.
- Pass a time zone to date formatting in tests (`formatMemoTime(time, "Asia/Tokyo")`).

### Cleaning up

- A test leaves the page as it found it. Browser tests reset `localStorage`, `data-theme`, the viewport and the mouse after each test (`src/test/browser-setup.ts`); undo anything else a test sets on `<html>` or `<body>`.
- Vitest restores spies and stubbed globals after each test (`restoreMocks`, `unstubGlobals`); leave that to it, and give a new project `extends: true`. It doesn't undo a `mockImplementation` set during a test on a `vi.fn` or a `vi.mock(…, { spy: true })` mock: reset those with `mockReset` in `onTestFinished`, or in `afterEach` when every test sets one. Setting the mock's value again in `beforeEach` also works.
- Tests that use real `navigator.locks` name them through `testLocks` (`shared/test/locks.ts`), since locks outlive a test.

## Node.js tests

- Fake time with `useFakeClock` (`src/test/clock.ts`), not plain `vi.useFakeTimers()`: fake-indexeddb runs on `setImmediate`, which must stay real.
- Stub only the globals needed with `vi.stubGlobal` instead of adding happy-dom.
- Simulate failed IndexedDB writes with `failNextWrite` or `failWrites`, and failed deletes with `failDeletes` (`shared/test/memos.ts`). They abort the transaction, which a value that can't be stored doesn't.

## Browser tests

These are about the tests in `src/`.

- Animations play at 10× speed; a test that watches an animation midway wraps itself in `normalSpeedAnimations` or stops it with `holdAnimations` (`src/test/chromium.ts`).
- The route is faked (`src/test/fake-route.svelte.ts`). Tests that touch `history` use `markHistory` (`src/test/history.ts`).
- The focus guard fails a test whose focus falls to `body`. When a dialog returns focus to an opener outside the rendered component, use `focusStandIn()` (`src/test/stand-in.ts`). `allowFocusLoss()` is only for tests that drop focus on purpose, with the reason in a comment.
- A Svelte warning (`[svelte] …` in the console) fails the test that printed it, hooks included. Fix its cause; where a warning is expected, silence it in that test with `vi.spyOn(console, "warn")` and give the reason in a comment.
- `src/test/browser-setup.ts` unmounts what a test rendered before the test file's `afterEach` runs, so leave unmounting out of `afterEach`: a second `unmount()` warns `lifecycle_double_unmount`.
- Measuring tests use a font size and line height unlike the page defaults (`measuredTextarea`, `measure`) and place the target in a container shaped like the app's, so a missing offset can't pass by chance.
- Elements that tests create are styled with `style`: classes written only in tests aren't in the CSS.
- Fakes of a module are typed `satisfies Partial<typeof real>`, so they break when the real one changes. `satisfies` doesn't notice an unknown name inside a spread: put it on the spread object too. It also narrows `false` to that one value: write `false as boolean`, so that tests can set `true`.
- `toHaveTextContent` matches the whole text; use `toMatchTextContent` for a part.
- Playwright treats `aria-disabled` buttons as not clickable: press them with `click({ force: true })`, and read `disabled` itself, since `toBeEnabled` and `toBeDisabled` look at `aria-disabled`.
- Modifier clicks use Shift: on macOS, Control-click becomes a right-click.
- In headless Chromium, clicking a select opens it (`:open` matches) and takes focus out of it, but the list isn't drawn. Click it again to close it before checking the select itself, and check the list's look by hand.

## Server tests

- Server integration tests in one file share a D1 database: create memos with new IDs and check `seq` relative to a value read in the test.
- Test the scheduled jobs by calling `scheduled` from `worker/index.ts` with `createScheduledController`; `exports.default.scheduled` passes a `Date` that D1 rejects.
- Type byte bodies sent with `fetch` as `Uint8Array<ArrayBuffer>`; a plain `Uint8Array` shows an editor error that `npm run check` doesn't.

## Checking that a test catches a break

`scripts/break-check.ts` breaks the code on purpose. It replaces the one occurrence of a string in a file, runs the tests you name, and puts the file back:

```console
$ node scripts/break-check.ts shared/memo.ts "existing.has(memo.categoryId)" "true" shared/memo.test.ts
```

- When something fails, the script runs the tests once more without a break: once for a whole list, and again for a break's own tests when Vitest gives up on a file of the list, such as a browser test without a browser. What fails there too is listed as not counted: a test in that list can't show that it catches a break until it passes.
- When the string or its replacement starts with `-`, put `--` before the arguments.
- For several breaks, list them in a JSON file and pass it with `--list`; `--help` shows the file's shape.
- A break that keeps the tests from running, such as one that doesn't parse, is reported as not run, not as caught: keep each break valid code.
- Run it in a copy of the project, such as a git worktree: a running dev server reloads the broken file. Build nothing in that copy meanwhile: the break would be in the build.

## Other checks

- A fix for a flaky test: reproduce the failure first, then see the fix remove it. Slowing the CPU reproduces timing failures more reliably than parallel runs: `chromium().send("Emulation.setCPUThrottlingRate", { rate: 60 })`, with `chromium` from `src/test/chromium.ts`.
- A check that covers every test (shared test setup, such as a guard in `src/test/browser-setup.ts`) has no test of its own: write a temporary test that should trip it, see it fail, then delete that test.
- A change with no code a test can cover (workflows, config): check it with the tool that reads it, such as actionlint, and see that tool catch a deliberate mistake.
- After changing what the page loads (another origin, another WebAssembly module), check for CSP violations under `npm run preview`: the dev server doesn't apply `_headers`.
