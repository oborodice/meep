# Tests

Each item names what to look at, and what is right. What breaks it is a finding only when it is shown as [What counts as a finding](../skills/audit-tests/SKILL.md#what-counts-as-a-finding) says. The brackets give what a group comes from.

## What runs

[[Test levels](../../docs/TESTING.md#test-levels) and [Any test](../../docs/TESTING.md#any-test) in TESTING.md, [Tests and checks](../../docs/CONTRIBUTING.md#tests-and-checks) in CONTRIBUTING.md, `.github/workflows/ci.yml`.] `tests/vitest.config.test.ts` checks on every change that each test file belongs to exactly one project.

- **T1**: CI runs every test, on every pull request and every push to `main`. The number of test files that [`ci-history.ts`](../skills/audit-tests/scripts/ci-history.ts) prints for the last run on `main` is what `git ls-tree -r --name-only <its commit>` lists with `.test.ts` at the end, and nothing in `ci.yml` narrows it: a filter of paths or branches, a condition, a flag, an exit code that is ignored.
- **T2**: Each command that CONTRIBUTING.md asks for before a pull request and each job of `lefthook.yml` is also a step of CI. A change that skipped the hook meets the same checks.
- **T3**: Each step of the job `static` fails for the mistake it is there for. Make one for each, run the step's command as it stands in `ci.yml`, and put it back: a fixup commit on a branch that `git merge --no-ff` brought in, wrong formatting, a type error in each folder that has a `tsconfig.json`, a Svelte warning, a column without its migration, a change to a released migration, an invalid `openapi.yml`, a workflow with a wrong expression, a build that can't resolve an import, a button renamed in the app but not in the tools that the audits share.
- **T4**: `main` accepts a pull request only when every job of `ci.yml` that checks something has passed: `gh api "repos/{owner}/{repo}/rules/branches/main"` names them all.
- **T5**: What the shared settings promise holds in every project of `vitest.config.ts`: a spy, a stubbed global and a recorded call are gone in the next test. Show it with a temporary file of two tests in each project.
- **T6**: Each guard in the files that `setupFiles` names trips: the focus that falls to `body`, a Svelte warning, and the resets of the storage, the theme, the viewport and the mouse. Write one temporary test that should trip each, and a second one that would see what the first left behind.
- **T7**: An error outside a test fails the run, in each project: an unhandled rejection, a throw in a timer, a throw in a hook. A timer in the project `worker` is the exception, since workerd keeps its throw to itself: there, see that no code in `worker/` sets one. No setting and no helper swallows it.
- **T8**: The tests give the same result on another machine: with `TZ=America/New_York` and `TZ=Asia/Kolkata`, with `LANG=en_US.UTF-8` and `LANG=ja_JP.UTF-8`, and with an `app.config.local.ts` that sets every setting to another value. The Node.js projects are enough for the first two.
- **T9**: Each `timeout-minutes` in the workflows fits what `ci-history.ts` prints: the longest run that passed took at most two thirds of it, and a single test that hangs ends before the job does, with its name in the log. Every job has one.
- **T10**: What is only in the built app is seen by something before a release. List what the tests and the dev server don't have (`_headers`, the Service Worker's list of files, the plugins of `vite.config.ts`, the code that `import.meta.env` switches on), break one line of each, and run every step of CI. The build is in `.cloudflare/output/v1/workers/default/`.

## Unsteady and slow

[[Any test](../../docs/TESTING.md#any-test) and [Other checks](../../docs/TESTING.md#other-checks) in TESTING.md. Printed by [`ci-history.ts`](../skills/audit-tests/scripts/ci-history.ts).]

- **T11**: No test failed and passed at the same commit. For each that is printed, look at whether the test or its code changed since (`git log -- <file>`). If not, make the failure happen, slowing the CPU as "Other checks" describes, and name what the test doesn't wait for.
- **T12**: No test failed in runs whose branch touched neither it nor what it covers. Compare them for the other failures, which are printed with the run and its branch.
- **T13**: Every fixed wait that [`test-spots.ts`](../skills/audit-tests/scripts/test-spots.ts) prints is there because the length itself matters, or belongs to a helper that says why.
- **T14**: A test that something does not happen would notice if it did. For each with a timer, a request or a notice in it, make the thing happen a moment later than usual: the test still fails.
- **T15**: The order makes no difference: `npx vitest run --sequence.shuffle.tests --sequence.seed=<number>` passes with three seeds, for each project. In a file whose comments say that the order matters, a failure counts only when a likely change, not a test added at its end, runs into it.
- **T16**: No result depends on the date or on how fast the machine is: look for `Date.now()`, `new Date()` and `performance.now()` in the tests, and ask what they give at midnight, at the end of a month and on the day the clocks change.
- **T17**: The slowest files and tests take their time for what they check. Look for one that starts, loads or waits more than it needs: it is a finding when your change makes the job `test` or that file at least five seconds shorter.
- **T18**: A test that waits for something fails within its time limit with a message that says what was missing. Break what it waits for, for one test in each project: the message doesn't name only the time limit, and the tests after it still pass.

## Fakes

[[What to fake](../../docs/TESTING.md#what-to-fake) in TESTING.md. `src/test/`, `shared/test/`, `worker/test/`, `scripts/test/`.]

- **T19**: Each module that `test-spots.ts` prints as replaced is one of the boundaries that "Any test" lists. For any other, break the call to it in the code: a test fails.
- **T20**: Each stand-in for a store in `src/test/` starts in a state that the real one can have, tells the screen about the same changes, and its functions return what the real ones do. Compare them member by member. Where a comment says that something isn't covered, the test it points at covers it.
- **T21**: A stand-in follows the real thing when that changes: rename a member of each real store, and `npm run check` stops at the stand-in, or a test fails. Take also a member that the stand-in gets through a spread, since `satisfies` doesn't check those.
- **T22**: `stubBrowser` (`src/test/browser.ts`) does what browsers do, for all that the code relies on: when each event comes, in which order, what isn't delivered to the tab that sent it, what may throw. For each difference, a test in the project `browser` covers the code that meets it.
- **T23**: What the code relies on in IndexedDB is the same in fake-indexeddb: when a transaction commits by itself, an aborted write, a blocked upgrade, a connection that the browser closes, stored `Blob`s. Go through what `shared/db/` relies on by its comments.
- **T24**: The answers that tests give in the server's place (`shared/test/server.ts` and the tests of `shared/api.ts`) are answers that the Worker gives: for each route the same status, headers and body. Send the same request in a temporary test in `worker/`, and compare.
- **T25**: The helpers that make something fail do it as the real failure does: which error, at which moment, and what has been stored by then. Compare `failNextWrite` and `failWrites` with a full storage, and the fake requests with a lost connection and one that runs out of time.
- **T26**: What the local D1, R2 and workerd do differently from Cloudflare isn't what a test relies on. Take what the comments in `worker/` say about batches, limits, headers and scheduled jobs, look it up in Cloudflare's documentation, and see which tests would pass either way.
- **T27**: What the tests of the scripts give as a command's output is what that command prints, at the version in use: with no results, several, an error, and the exit code. Run each command that reads, and compare.

## Passing for the wrong reason

[[Any test](../../docs/TESTING.md#any-test), the last list of [Tests](../../docs/REVIEWING.md#tests) in REVIEWING.md. The places are printed by [`test-spots.ts`](../skills/audit-tests/scripts/test-spots.ts).]

- **T28**: Each test that is printed as having no assertion fails when what it names is broken: through a helper, a wait or a throw.
- **T29**: A check inside a condition or a loop always runs: the list is never empty, and each branch is taken by a row of the test.
- **T30**: Each check that passes for many values names the value, or a wrong one can't get there. Put a wrong value in its place, and see the test fail.
- **T31**: A test that something is absent, empty or not called has another beside it, with the same setup, where it is there. Without one, break the setup: the test fails.
- **T32**: The expected value is written out or comes from a constant, not from the function under test or a copy of its formula.
- **T33**: Look at the values that the tests send, restore and keep: would doing nothing pass?
- **T34**: Compare the body of each test with all that its name promises. Where a name holds two promises, break each.
- **T35**: Each row of an `it.each` reaches something that the others don't: for two rows that look alike, find the break that only one of them catches.
- **T36**: A test of a failure checks which failure it was, and what is left afterwards.
- **T37**: Each check of how the code is built (counted calls, class names, styles, storage keys) guards a contract that "Any test" allows. For any other, make a change that keeps the behavior and fails the test.
- **T38**: Compare the lists that `break-check.ts` printed: for each pair of tests that always fails together, look for a break that only one catches.
- **T39**: Each guard that a test switches off (a focus that may fall, a silenced warning, a type error let through) is still needed: take the line out and run the test, in its file and alone (`-t`), since an earlier test in the file can hide the need. The reason beside it holds.
- **T40**: Every test is about something the app still does. Search the names for what `src/`, `worker/` and `docs/` no longer know.
- **T41**: Each file that [`untested-files.ts`](../skills/audit-tests/scripts/untested-files.ts) prints decides nothing: one that decides something has a test file of its own, as "Any test" asks. Break each condition in it, to see what the tests that import it let through.
- **T42**: Each helper in the `test/` folders is right by reading, is used, and does what its comment says. One that decides something has a test that would fail without it.

## How they are written

[TESTING.md, and the lists [Tests](../../docs/REVIEWING.md#tests) and [Code](../../docs/REVIEWING.md#code) in REVIEWING.md.]

- **T91**: Hold each test against every rule of TESTING.md for its kind, and against those two lists, also where no other item asks for them. Look above all at these: it is at the lowest level that can show the behavior, it uses the helpers in the `test/` folders and the code's constants instead of its own, and its name and comments are as [Language](../../docs/CODE.md#language) and [Comments](../../docs/CODE.md#comments) say.

## What a break must not get past

For each item, choose and try breaks as [Breaking the code](../skills/audit-tests/SKILL.md#breaking-the-code) says. Right is: a test, the type check or the lint fails for every one that a person would notice. The words after the files say which promises to break first.

### What a device keeps and sends

[[Client data and sync](../../docs/ARCHITECTURE.md#client-data-and-sync), the [hard rules](../../AGENTS.md#hard-rules).]

- **T43**: `shared/send.ts`: the order of sending, one sender at a time, what each answer does to the queued change, images that are asked for again.
- **T44**: `shared/db/`, writing: each change and its place in the outbox are one transaction, and a write that fails leaves neither.
- **T45**: `shared/db/received.ts`: a change that isn't sent yet is kept, field by field; what was deleted stays deleted; the received number is stored together with what was received.
- **T46**: `shared/db/connection.ts`: a new version, a blocked one, a connection that is closed. Rows and outbox entries as the last release stored them are read by a test.
- **T47**: `shared/api.ts`: each status becomes the right kind of failure, each request carries what the Worker asks for, and gives up after its time.
- **T48**: `src/lib/sync/sync.ts`: each thing that starts sending and receiving, the wait after a failure, and what stops it: hidden, signed out, outdated.
- **T49**: `src/lib/sync/update.ts`, `other-tabs.ts`, `close-when-outdated.svelte.ts` and `shared/build.ts`: an old tab stops, says so and changes to the new version; other tabs are told only after a write.
- **T50**: `src/lib/storage/`: a write that failed is tried again and never lost, and one tab at a time saves an edited text.
- **T51**: `src/lib/sync/sync-status.svelte.ts` and `first-receipt.svelte.ts`: each condition for each state that the notices show.
- **T52**: `src/lib/auth/session.svelte.ts`, `sign-out.ts` and `unfinished-sign-out.ts`: when signing in is asked for, what signing out sends, asks and deletes, and in which order.
- **T53**: `sw/sw.ts`: the background sending, what it does when that fails, which requests it answers from its cache, and that a new version waits.
- **T54**: The names that devices already hold or that old and new versions share, and that `src/lib/storage/names-on-devices.integration.test.ts` doesn't write out: the channels, the hidden username `meep` that password managers keep, and any added since. Change each one: a test fails, or a comment at the name says what a change does.
- **T55**: `src/lib/memos/memos.svelte.ts` (with `undo-offer/`) and `src/lib/categories/categories.svelte.ts`: adding, the wait before saving, leaving, the trash, undoing, restoring, deleting for good, the order, and what arrives meanwhile.

### The Worker

[[Server](../../docs/ARCHITECTURE.md#server), `/api/v1` in the [hard rules](../../AGENTS.md#hard-rules).]

- **T56**: `worker/synced.ts` and `worker/seq.ts`: a request that comes twice, one that another device's change came before, and the number that every write raises together with the change.
- **T57**: `worker/app/memos.ts`, `worker/app/categories.ts` and `worker/app/changes.ts`: each field that is written, kept or refused, what a deletion empties, and what a device asks for since a number.
- **T58**: `worker/validate.ts` and the schemas: each limit, on both sides of it. A 400 only for what can never succeed.
- **T59**: `worker/app/auth.ts`, `worker/secret.ts` and `worker/app/index.ts`: every route without a sign-in, with an expired and with an ended one; each attribute of the cookie; signing out.
- **T60**: `worker/app/sign-in-throttle.ts` and `worker/app/source-key.ts`: the count, the time, whom it counts for, and what a right passphrase does to it.
- **T61**: `worker/app/build-check.ts`: an old version is refused before anything is read or written, on every route it covers.
- **T62**: `worker/app/images.ts`, `worker/image-keys.ts` and `worker/image-cleanup.ts`: what may be stored and read, the headers of an answer, and which images the daily job deletes and leaves.
- **T63**: `worker/trash.ts` and `scheduled` in `worker/index.ts`: what is old enough, a job that fails while the others go on, and a trigger that nothing handles.
- **T64**: `worker/v1/`: the token, each parameter alone and combined, the fields of each answer, and moving to the trash. A field renamed or taken out of an answer fails a test, also when `openapi.yml` is generated again.
- **T65**: `worker/index.ts`: what a client and the logs get to see of an unknown address and of an error. No submitted value is in either.
- **T66**: `migrations/` and `worker/schema.ts`: `worker/migrations.integration.test.ts` fills every table and column that the last release has. Break a migration that the last release doesn't have, or a copy of the last one. Stage what you change: `npm run db:check` looks only at git's index.

### What the app shows

[[Interaction and accessibility](../../docs/UI.md#interaction-and-accessibility) and the rest of UI.md. The markup counts as code: conditions, attributes and handlers.]

- **T67**: `src/App.svelte`, `src/start.ts` and `src/main.ts`: each part that is shown, when, and what it is handed. Take out each component and each prop once.
- **T68**: `src/lib/memos/MemoForm.svelte` and `src/lib/ui/TooLongAlert.svelte`: when a memo is added, what stays in the composer, the shortcuts, the limit. `drafts.svelte.ts`: what is kept over other screens and reloads, taking over what a closed tab left, two tabs, a deleted category.
- **T69**: `src/lib/memos/card/`, the text: showing, editing, leaving, an emptied card, a memo that changes or goes meanwhile, folding.
- **T70**: `src/lib/memos/card/link/`: which letters are a link, what opens, and where the underline and the bubble are.
- **T71**: `src/lib/memos/edit-history.svelte.ts`, and every key handler in `src/`: undoing, redoing, and a key that belongs to an IME, in the order of events of Chrome and of Safari.
- **T72**: The lists in `src/lib/memos/` (`IncrementalList`, `MemoList`, `TrashList`, `TypedMemoGone`, `undo-offer/UndoTrash`, `undo-offer/UndoRemoveImages`, `EmptyMessage`, `card-list-focus.ts`, `rows-in-view.ts`): the first, the last and the next step, and what is chosen when an entry goes.
- **T73**: `src/lib/categories/`: adding, renaming, deleting with its confirmation, a category that another device deleted, and the names that are refused.
- **T74**: `src/lib/images/attach/`, `resize.ts` and `src/lib/memos/card/card-attachments.ts`: every way to attach, the limits on number and size, the location that is removed from a photo, a file that isn't an image, leaving while images are made smaller.
- **T75**: `src/lib/images/load.ts`, `loaded-image.svelte.ts` and the thumbnails: an image that comes late, never or after its card is gone.
- **T76**: `src/lib/images/viewer/`: opening, moving, zooming, each way of closing, saving a file.
- **T77**: `src/lib/nav/`: each address, back and forward, the drawer, the menu, and which layer Esc and back close.
- **T78**: The forms, buttons and notices in `src/lib/auth/`, `src/lib/sync/` and `src/lib/storage/`: when each shows, when it goes, and what pressing it does while it is busy.
- **T79**: `src/lib/ui/`, `src/lib/focus/`, `src/lib/theme/` and the files directly in `src/lib/`: a shared part keeps its promise for everyone who uses it.
- **T80**: What screen readers are given: take out each `aria-` attribute, role, label and live region, one for each component. Take out each call that moves the focus.
- **T81**: `src/app.css` and `index.html`: each color that UI.md gives a contrast for, in both themes, the width where the layout changes, the touch size, and the settings for reduced motion.

### The build and the scripts

[[Scripts](../../docs/CODE.md#scripts), [Settings](../../docs/ARCHITECTURE.md#settings).]

- **T82**: `vite/`, `vite.config.ts` and `cloudflare.config.ts`: the settings of a self-hoster in every place that uses them, the name of the build, the licenses, each binding and each scheduled time.
- **T83**: `scripts/deploy.ts` and `scripts/update.ts`: each command that fails stops what comes after it, in the right order, with an exit code that says so.
- **T84**: The other files of `scripts/`: each choice between two ways, and what is put back after a failure or Ctrl-C.
- **T85**: `.agents/skills/work-issue/scripts/`: what it refuses to touch (a locked worktree, uncommitted changes, someone else's commits), and what it reports when CI didn't pass. `.agents/skills/review-pr/scripts/`: that no changed file and no fitting item is left out without a word.
- **T86**: `.agents/skills/*/scripts/` of the audits: a function that makes something fail does so, and a script that finds nothing because it couldn't look says that instead.
- **T87**: The tests about the repository itself (`tests/`, `scripts/run-directly.test.ts`, `.agents/skills/skills.test.ts`): put in one case that each should find. The lists of exceptions in them hold only what still exists and still needs it.

### Everywhere

[The points of [Tests](../../docs/REVIEWING.md#tests) in REVIEWING.md that cut across the files.]

- **T88**: Every limit, on the limit and one over it: search `shared/`, `src/`, `sw/` and `worker/` for constants named `MAX_`, `MIN_`, `…_LIMIT`, `STEP` and `…_MS`, and move each comparison that uses one.
- **T89**: Every `catch`, `.catch(` and `finally` in `src/`, `shared/`, `sw/` and `worker/`: empty those that the items above left out.
- **T90**: Every `clearTimeout`, `abort()`, `disconnect()`, `removeEventListener` and function that an effect returns: take it out where something late could then reach the person.
