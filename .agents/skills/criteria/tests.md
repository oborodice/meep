# Tests

Each item names what is right.

The items under "What a device keeps and sends", "The Worker", "What the app shows", "The build and the scripts" and "Everywhere" name code, most by what it does. Each asks this of that code: for every break that a person would notice, a test, the type check or the lint fails. The rest of an item names the promises that matter most.

## What runs

- **T1**: CI runs every test, on every pull request and every push to `main`. Nothing in its settings narrows it: a filter of paths or branches, a condition, a flag, an exit code that is ignored.
- **T2**: Each command that CONTRIBUTING.md asks for before a pull request and each check of the pre-commit hook is also a step of CI. A change that skipped the hook meets the same checks.
- **T3**: Each step of CI that checks the code without running the tests fails for the mistake it is there for.
- **T4**: `main` accepts a pull request only when every job of CI that checks something has passed.
- **T6**: Each guard in the shared setup of the tests trips.
- **T7**: An error outside a test fails the run, wherever the tests run: an unhandled rejection, a throw in a timer, a throw in a hook. No setting and no helper swallows it.
- **T8**: The tests give the same result on another machine: with `TZ=America/New_York` and `TZ=Asia/Kolkata`, with `LANG=en_US.UTF-8` and `LANG=ja_JP.UTF-8`, and with a local file of settings that sets every one to another value.
- **T9**: Each time limit in CI fits the runs: the longest run that passed took at most two thirds of it, and a single test that hangs ends before the job does, with its name in the log. Every job has one.
- **T10**: What the tests and the dev server don't have, because it is only in the built app, is seen by something before a release.

## Unsteady and slow

- **T11**: [audit: needs CI's records or many runs] No test failed and passed at the same commit.
- **T12**: [audit: needs CI's records or many runs] No test failed in runs whose branch touched neither it nor what it covers.
- **T13**: [audit: the list Tests] Every fixed wait is there because the length itself matters, or belongs to a helper that says why.
- **T14**: A test that something does not happen would notice if it did. It still fails when the thing happens a moment later than usual, after a timer, a request or a notice.
- **T15**: [audit: needs CI's records or many runs] The order makes no difference. In a file whose comments say that the order matters, a failure counts only when a likely change, not a test added at its end, runs into it.
- **T16**: No result depends on the date or on how fast the machine is: ask what the tests give at midnight, at the end of a month and on the day the clocks change.
- **T17**: [audit: needs CI's records or many runs] The slowest files and tests take their time for what they check: none could be five seconds shorter and check the same.
- **T18**: A test that waits for something fails within its time limit with a message that says what was missing, and the tests after it still pass.

## Fakes

- **T19**: [audit: the list Tests] Each module that a test replaces is a boundary to the outside, such as the network, the storage or the clock.
- **T20**: Each stand-in for a store starts in a state that the real one can have, tells the screen about the same changes, and its functions return what the real ones do. Where a comment says that something isn't covered, the test it points at covers it.
- **T21**: A stand-in follows the real thing when that changes: rename a member of each real store, and the type check stops at the stand-in, or a test fails.
- **T24**: The answers that tests give in the server's place are answers that the server gives: for each route the same status, headers and body.
- **T25**: The helpers that make something fail do it as the real failure does: which error, at which moment, and what has been stored by then.
- **T27**: What the tests of the scripts give as a command's output is what that command prints, at the version in use: with no results, several, an error, and the exit code.

## Passing for the wrong reason

- **T28**: A test that has no assertion of its own fails when what it names is broken: through a helper, a wait or a throw.
- **T29**: A check inside a condition or a loop always runs: the list is never empty, and each branch is taken by a row of the test.
- **T30**: Each check that passes for many values names the value, or a wrong one can't get there.
- **T31**: A test that something is absent, empty or not called has another beside it, with the same setup, where it is there.
- **T32**: The expected value is written out or comes from a constant, not from the function under test or a copy of its formula.
- **T33**: [audit: the list Tests] Doing nothing doesn't pass: the values that the tests send, restore and keep differ from what is there without it.
- **T34**: [audit: the list Tests] The body of each test checks all that its name promises, both of them where a name holds two promises.
- **T35**: [audit: the list Tests] Each row of a table of test cases reaches something that the others don't.
- **T36**: A test of a failure checks which failure it was, and what is left afterwards.
- **T37**: [audit: the list Tests] Each check of how the code is built (counted calls, class names, styles, storage keys) guards a contract between parts, such as a stored value that the next version reads.
- **T38**: [audit: the list Tests] No two tests always fail together: a break exists that only one of them catches.
- **T39**: Each guard that a test switches off (a focus that may fall, a silenced warning, a type error let through) is still needed. The reason beside it holds.
- **T40**: [audit: the list Tests] Every test is about something the app still does.
- **T41**: [audit: the list Tests] Each file that decides something has a test file of its own.
- **T42**: Each shared helper of the tests is right by reading, is used, and does what its comment says. One that decides something has a test that would fail without it.

## How they are written

- **T91**: [audit: the list Tests, and the rules on language] Each test keeps every rule that the project has for its kind, also where no other item asks for them. The ones broken most easily: it is at the lowest level that can show the behavior, and it uses the existing helpers and the code's constants instead of its own. Its name is in the [language](../working-rules/records.md#language) that the project gives test names, else in English.

## What a break must not get past

### What a device keeps and sends

- **T43**: [audit: the list Tests, for each changed branch] Sending: the order, one sender at a time, what each answer does to the queued change, images that are asked for again.
- **T44**: [audit: the list Tests, for each changed branch] Writing on the device: each change and its place in the outbox are one transaction, and a write that fails leaves neither.
- **T45**: [audit: the list Tests, for each changed branch] Storing what is received: a change that isn't sent yet is kept, field by field; what was deleted stays deleted.
- **T46**: [audit: the list Tests, for each changed branch] The device's database: rows and outbox entries as the last release stored them are read by a test.
- **T47**: [audit: the list Tests, for each changed branch] Requests: each status becomes the right kind of failure, each request carries what the server asks for, and gives up after its time.
- **T48**: [audit: the list Tests, for each changed branch] When a device syncs: each thing that starts sending and receiving, the wait after a failure, and what stops it: hidden, signed out, outdated.
- **T49**: [audit: the list Tests, for each changed branch] Versions and tabs: an old tab stops, says so and changes to the new version; other tabs are told only after a write.
- **T50**: [audit: the list Tests, for each changed branch] Saving: a write that failed is tried again and never lost, and one tab at a time saves an edited text.
- **T51**: [audit: the list Tests, for each changed branch] How the sync is going: each condition for each state that the notices show.
- **T52**: [audit: the list Tests, for each changed branch] Signing in and out: when signing in is asked for, what signing out sends, asks and deletes, and in which order.
- **T54**: The names that devices already hold or that old and new versions share. When one changes, a test fails, or a comment at the name says what a change does.
- **T55**: [audit: the list Tests, for each changed branch] The entries and their groups: adding, the wait before saving, leaving, the trash, undoing, restoring, deleting for good, the order, and what arrives meanwhile.

### The Worker

- **T56**: [audit: the list Tests, for each changed branch] Every write: a request that comes twice, and one that another device's change came before.
- **T57**: [audit: the list Tests, for each changed branch] What devices write and ask for: each field that is written, kept or refused, what a deletion empties, and what a device asks for since the last time.
- **T58**: [audit: the list Tests, for each changed branch] Checking what is sent: each limit, on both sides of it.
- **T59**: [audit: the list Tests, for each changed branch] The sign-in: every route without one, with an expired and with an ended one; each attribute of the cookie; signing out.
- **T60**: [audit: the list Tests, for each changed branch] The limit on wrong sign-ins: the count, the time, whom it counts for, and what a successful one does to it.
- **T61**: [audit: the list Tests, for each changed branch] The check of the version: an old one is refused before anything is read or written, on every route it covers.
- **T62**: [audit: the list Tests, for each changed branch] Images: what may be stored and read, the headers of an answer, and which images the daily job deletes and leaves.
- **T63**: [audit: the list Tests, for each changed branch] Scheduled jobs: what is old enough to be deleted, a job that fails while the others go on, and a trigger that nothing handles.
- **T64**: [audit: the list Tests, for each changed branch] The public API: the token, each parameter alone and combined, the fields of each answer, and moving to the trash. A field renamed or taken out of an answer fails a test, also when the description of the API is generated again.
- **T65**: [audit: the list Tests, for each changed branch] What a client and the logs get to see of an unknown address and of an error. No submitted value is in either.
- **T66**: [audit: the list Tests, for each changed branch] Migrations: the test that applies them fills every table and column that the last release has.

### What the app shows

The markup counts as code: conditions, attributes and handlers.

- **T67**: [audit: the list Tests, for each changed branch] The frame of the app and its start: each part that is shown, when, and what it is handed.
- **T68**: [audit: the list Tests, for each changed branch] Writing an entry: when it is added, what stays in the field, the shortcuts, the limit. Drafts: what is kept over other screens and reloads, taking over what a closed tab left, two tabs.
- **T69**: [audit: the list Tests, for each changed branch] The text of an entry: showing, editing, leaving, one that was emptied, one that changes or goes meanwhile, folding.
- **T70**: [audit: the list Tests, for each changed branch] Links in a text: which letters are a link, what opens, and where the underline and the bubble are.
- **T71**: [audit: the list Tests, for each changed branch] The history of an edit, and every key handler: undoing, redoing, and a key that belongs to an IME, in the order of events of Chrome and of Safari.
- **T72**: [audit: the list Tests, for each changed branch] The lists: the first, the last and the next step, and what is chosen when an entry goes.
- **T73**: [audit: the list Tests, for each changed branch] The groups of entries: adding, renaming, deleting with its confirmation, one that another device deleted, and the names that are refused.
- **T74**: [audit: the list Tests, for each changed branch] Attaching images: every way to attach, the limits on number and size, the location that is removed from a photo, a file that isn't an image, leaving while images are made smaller.
- **T75**: [audit: the list Tests, for each changed branch] Showing images: one that comes late, never or after its card is gone.
- **T76**: [audit: the list Tests, for each changed branch] The image viewer: opening, moving, zooming, each way of closing, saving a file.
- **T77**: [audit: the list Tests, for each changed branch] Getting around: each address, back and forward, the drawer, the menu, and which layer Esc and back close.
- **T78**: [audit: the list Tests, for each changed branch] The forms, buttons and notices on signing in, syncing and storage: when each shows, when it goes, and what pressing it does while it is busy.
- **T79**: [audit: the list Tests, for each changed branch] What several parts of the app share keeps its promise for everyone who uses it.
- **T80**: [audit: the list Tests, for each changed branch] What screen readers are given: each `aria-` attribute, role, label and live region, and each call that moves the focus.
- **T81**: [audit: the list Tests, for each changed branch] The styles of the whole page: each color that has to keep a contrast, in every theme, the width where the layout changes, the touch size, and the settings for reduced motion.

### The build and the scripts

- **T82**: [audit: the list Tests, for each changed branch] The build: each setting in every place that uses it, the name of the build, the licenses.
- **T83**: [audit: the list Tests, for each changed branch] The scripts that deploy and update: each command that fails stops what comes after it, in the right order, with an exit code that says so.
- **T84**: [audit: the list Tests, for each changed branch] The other scripts: each choice between two ways, and what is put back after a failure or Ctrl-C.
- **T85**: `.agents/skills/work-issue/scripts/`: what it refuses to touch (a locked worktree, uncommitted changes, someone else's commits), and what it reports when CI didn't pass. `.agents/skills/review-pr/scripts/`: that no heading goes unanswered, and that no item without a mark for the audits is left out without a word. `.agents/skills/merge-pr/scripts/`: that nothing is merged but the approved content, after CI passed on it together with the present default branch, and that the last line says what came of it.
- **T86**: `.agents/skills/*/scripts/` of the audits: a function that makes something fail does so, and a script that finds nothing because it couldn't look says that instead.
- **T87**: [audit: the list Tests, for each changed branch] The tests about the repository itself: each finds the case that it is there for. The lists of exceptions in them hold only what still exists and still needs it.

### Everywhere

- **T88**: [audit: the list Tests, for each changed branch] Every limit, on the limit and one over it: the comparisons with the constants that hold a limit, a step or a time.
- **T89**: [audit: the list Tests, for each changed branch] Every `catch` and `finally`.
- **T90**: [audit: the list Tests, for each changed branch] Every line that stops or outdates what is still under way (a timer, a request, an observer, a listener), where something late could then reach the person.
