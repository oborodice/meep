# Tests: with the tools in round brackets

## What runs

- **T2** (lefthook): The checks of the hook are the jobs of `lefthook.yml`.
- **T5** (Vitest): What the shared settings promise holds in every project of `vitest.config.ts`: a spy, a stubbed global and a recorded call are gone in the next test.
- **T6** (Vitest): The setup is the files that `setupFiles` names.
- **T7** (Vitest, Workers): This holds in each project of `vitest.config.ts`. A timer in the one that runs in workerd is the exception, since workerd keeps its throw to itself: there, see that no code of the Worker sets one.
- **T9** (GitHub Actions): The limits are the `timeout-minutes` in the workflows, set from measured run times. Without one, a hung job fails only after GitHub's default of 6 hours.
- **T10** (Vite, Workers, Service Worker): Look at `_headers`, the Service Worker's list of files, the plugins of `vite.config.ts` and the code that `import.meta.env` switches on.

## Unsteady and slow

- **T16** (JavaScript): Look for `Date.now()`, `new Date()` and `performance.now()` in the tests.
- **T18** (IndexedDB): A connection that waits for another to close says so with `blocked`: the test rejects on it.

## Fakes

- **T19** (browsers): Layout, canvas, Service Workers and WebAssembly are features of the platform. A test may also replace a module that places elements in the page, and one that moves the focus or changes the screen in a part that the test doesn't render.
- **T21** (TypeScript): A stand-in is typed `satisfies Partial<typeof real>`, so that it breaks when the real one changes. `satisfies` doesn't notice an unknown name inside a spread: put it on the spread object too. It also narrows `false` to that one value: write `false as boolean`, so that tests can set `true`.
- **T22** (browsers): The stand-in for the browser does what browsers do, for all that the code relies on: when each event comes, in which order, what isn't delivered to the tab that sent it, what may throw. For each difference, a test in a real browser covers the code that meets it.
- **T23** (fake-indexeddb): What the code relies on in IndexedDB is the same in fake-indexeddb: when a transaction commits by itself, an aborted write, a blocked upgrade, a connection that the browser closes.
- **T26** (Workers, D1, R2): What the local D1, R2 and workerd do differently from Cloudflare isn't what a test relies on. Take what the comments in the Worker's code say about batches, limits, headers and scheduled jobs, look it up in Cloudflare's documentation, and see which tests would pass either way.

## Passing for the wrong reason

- **T30** (Vitest, browsers, Tailwind): `toBeVisible` passes for a text that only a screen reader gets (`sr-only`). That a text shows on the screen, or doesn't, is seen from the size of its box. `toEqual` compares own properties, and a `Blob` or a `DOMRect` keeps its values behind methods and getters, so it passes for different ones too: compare `Blob`s by their contents (`text()`) and `DOMRect`s by their `toJSON()`.
- **T31** (Vitest): `expect.element`, `expect.poll`, `vi.waitFor` and `vi.waitUntil` try again until they pass, so one that waits for something to be absent passes once a timer has taken it away. A fake clock doesn't prevent that: each new try moves its time on. That something never came is checked once, with a plain `expect`, after the page is drawn, or with a time limit shorter than the timer's.

## How they are written

- **T98** (Vitest): Restoring the spies after each test (`restoreMocks`) doesn't undo a `mockImplementation` set during a test on a `vi.fn` or a `vi.mock(…, { spy: true })` mock. Reset those with `mockReset` in `onTestFinished`, or in `afterEach` when every test sets one. Setting the mock's value again in `beforeEach` also works.
- **T101** (Vitest): `toHaveTextContent` matches the whole text; `toMatchTextContent` is for a part.
- **T102** (Tailwind): Where the tests aren't among Tailwind's sources, classes written only in them aren't in the CSS: elements that tests create are styled with `style`.
- **T103** (Playwright): A button with `aria-disabled` counts as not clickable: press it with `click({ force: true })`. To check `disabled` itself, read it, since `toBeEnabled` and `toBeDisabled` look at `aria-disabled` too.
- **T104** (Playwright): Clicks with a modifier use Shift: on macOS, Control-click becomes a right-click.
- **T105** (Playwright): In headless Chromium, clicking a select opens it (`:open` matches) and takes the focus out of it, but the list isn't drawn. Click it again to close it before checking the select itself, and have a person check how the list looks.
- **T106** (Workers, D1): Scheduled jobs are tested by calling the entry's `scheduled` with `createScheduledController`; `exports.default.scheduled` passes a `Date` that D1 rejects.
- **T107** (TypeScript): Byte bodies sent with `fetch` are typed `Uint8Array<ArrayBuffer>`: a plain `Uint8Array` shows an error in the editor that the type check of the command line may not.

## What a break must not get past

### What a device keeps and sends

- **T46** (IndexedDB): The connection: a new version, a blocked one, one that is closed.
- **T53** (Service Worker): The Service Worker: the background sending, what it does when that fails, which requests it answers from its cache, and that a new version waits.

### The build and the scripts

- **T82** (Workers): Each binding and each scheduled time.

### Everywhere

- **T89** (JavaScript, IndexedDB): Every `.catch(` too, and writes to IndexedDB that fail.
- **T90** (JavaScript, Svelte): Look for `clearTimeout`, `abort()`, `disconnect()`, `removeEventListener` and every function that an effect returns, also one that only sets a flag.
