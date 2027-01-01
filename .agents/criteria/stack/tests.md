# Tests: with the tools in round brackets

## What runs

- **T2** (lefthook): The checks of the hook are the jobs of `lefthook.yml`.
- **T5** (Vitest): What the shared settings promise holds in every project of `vitest.config.ts`: a spy, a stubbed global and a recorded call are gone in the next test.
- **T6** (Vitest): The setup is the files that `setupFiles` names.
- **T7** (Vitest, Workers): This holds in each project of `vitest.config.ts`. A timer in the one that runs in workerd is the exception, since workerd keeps its throw to itself: there, see that no code in `worker/` sets one.
- **T9** (GitHub Actions): The limits are the `timeout-minutes` in the workflows.
- **T10** (Vite, Workers, Service Worker): Look at `_headers`, the Service Worker's list of files, the plugins of `vite.config.ts` and the code that `import.meta.env` switches on.

## Unsteady and slow

- **T16** (JavaScript): Look for `Date.now()`, `new Date()` and `performance.now()` in the tests.

## Fakes

- **T21** (TypeScript): Take also a member that the stand-in gets through a spread, since `satisfies` doesn't check those.
- **T22** (browsers): The stand-in for the browser does what browsers do, for all that the code relies on: when each event comes, in which order, what isn't delivered to the tab that sent it, what may throw. For each difference, a test in a real browser covers the code that meets it.
- **T23** (fake-indexeddb): What the code relies on in IndexedDB is the same in fake-indexeddb: when a transaction commits by itself, an aborted write, a blocked upgrade, a connection that the browser closes.
- **T26** (Workers, D1, R2): What the local D1, R2 and workerd do differently from Cloudflare isn't what a test relies on. Take what the comments in `worker/` say about batches, limits, headers and scheduled jobs, look it up in Cloudflare's documentation, and see which tests would pass either way.

## Passing for the wrong reason

- **T30** (Vitest, Tailwind): `toBeVisible` passes for a text that only a screen reader gets (`sr-only`). That a text shows on the screen, or doesn't, is seen from the size of its box.
- **T31** (Vitest): `expect.element`, `expect.poll`, `vi.waitFor` and `vi.waitUntil` try again until they pass, so one that waits for something to be absent passes once a timer has taken it away. A fake clock doesn't prevent that: each new try moves its time on. That something never came is checked once, with a plain `expect`, after the page is drawn, or with a time limit shorter than the timer's.

## What a break must not get past

### What a device keeps and sends

- **T46** (IndexedDB): The connection: a new version, a blocked one, one that is closed.
- **T53** (Service Worker): [audit: the list Tests, for each changed branch] The Service Worker: the background sending, what it does when that fails, which requests it answers from its cache, and that a new version waits.

### The build and the scripts

- **T82** (Workers): Each binding and each scheduled time.

### Everywhere

- **T89** (JavaScript): Every `.catch(` too.
- **T90** (JavaScript, Svelte): Look for `clearTimeout`, `abort()`, `disconnect()`, `removeEventListener` and every function that an effect returns, also one that only sets a flag.
