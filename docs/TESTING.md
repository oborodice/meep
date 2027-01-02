# Testing

How Meep's tests are divided, and the helpers they use. What holds for tests in any project, or in any with the same tools, isn't repeated here: agents read it in the criteria ([general](../.agents/skills/criteria/tests.md), [for the tools](../.agents/stacks/stack-svelte-cloudflare/parts/criteria/tests.md)).

## Test levels

`npm test` runs every test with Vitest, in projects that the file name chooses (`vitest.config.ts`):

- `*.test.ts`, in any folder (project `unit`): runs in Node.js. For code that decides from its inputs alone, without storage, the network or drawing the page.
- `*.svelte.test.ts`, in `src/` (project `unit-svelte`): runs in Node.js, with Svelte built for the browser. Unit tests of files that use runes (`*.svelte.ts`).
- `*.browser.test.ts`, in `src/` (project `browser`): runs in headless Chromium through Playwright, with the app's CSS. For components, and for code that measures the page or needs a browser feature.
- `*.integration.test.ts`, in `shared/` and `src/` (project `device`): runs in Node.js, with IndexedDB from fake-indexeddb. For code that reads or writes the device's data, such as the stores, the outbox and sending.
- `*.integration.test.ts`, in `worker/` (project `worker`): runs the Worker in a local workerd, with the bindings of `cloudflare.config.ts` and a D1 of its own for each test file, migrated first. For the API and the scheduled jobs.
- `*.browser.test.ts`, in `.agents/` (project `scripts-browser`): runs in Node.js and starts a Chromium of its own with Playwright, never at the same time as the other projects. For the functions of a script that run in a page.

## Any test

### What to fake

These entry points to the outside count as boundaries, which a test may fake: `shared/api.ts`, `shared/db.ts`, the stores (memos, categories, half-written memos, session, sync status), `hasFinePointer`, `reloadPage`, the route through `src/test/fake-route.svelte.ts`, and, in a script, `Shell` (`scripts/shell.ts`).

### Waiting

- Browser tests wait with `animationsDone`, `quietPeriod`, `nextFrame` and `queuedDone`.
- To see that something hasn't happened yet, look at a state such as `navigator.locks.query()`'s `pending`.
- To test that code waits for something, use `gate` (`src/test/gate.ts`), a fake that finishes only when the test releases it, or at its end.

### Values that reach the UI

To check that a value reaches the UI (is `$state`), watch it with `src/test/watch.svelte.ts` and call `flushSync()` after each change.

### Cleaning up

- Browser tests reset `localStorage`, `data-theme`, the viewport and the mouse after each test (`src/test/browser-setup.ts`); undo anything else a test sets on `<html>` or `<body>`.
- Vitest restores spies and stubbed globals after each test (`restoreMocks`, `unstubGlobals`); leave that to it.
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

## Server tests

Server integration tests in one file share a D1 database: create memos with new IDs and check `seq` relative to a value read in the test.

## Checking that a test catches a break

`scripts/break-check.ts` breaks the code on purpose. It replaces the one occurrence of a string in a file, runs the tests you name, and puts the file back. Run it in a copy of the project, such as a git worktree: a running dev server reloads the broken file. For example:

```sh
node scripts/break-check.ts shared/memo.ts "existing.has(memo.categoryId)" "true" shared/memo.test.ts
```

`--help` says the rest: how to try several breaks at once, and what isn't counted.

## Other checks

- To reproduce a flaky failure, slow the CPU, which is more reliable for timing than parallel runs: `chromium().send("Emulation.setCPUThrottlingRate", { rate: 60 })`, with `chromium` from `src/test/chromium.ts`.
- After changing what the page loads (another origin, another WebAssembly module), check for CSP violations under `npm run preview`: the dev server doesn't apply `_headers`.
