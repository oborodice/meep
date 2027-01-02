# Tests

Each item names what is right.

The items under "What a device keeps and sends", "The server", "What the app shows", "The build and the scripts" and "Everywhere" name code, most by what it does. Each asks this of that code: for every break that a person would notice, a test, the type check, the lint or something else that CI runs fails. The rest of an item names the promises that matter most. T99 asks for more: a test for each branch itself.

## What runs

The workflows, the hook, the settings and the shared setup of the tests, and every change to code or a setting that no test can cover.

- **T1**: CI runs every test, on every pull request and every push to `main`. Nothing in its settings narrows it: a filter of paths or branches, a condition, a flag, an exit code that is ignored.
- **T2**: Each command that CONTRIBUTING.md asks for before a pull request and each check of the pre-commit hook is also a step of CI. A change that skipped the hook meets the same checks.
- **T3**: Each step of CI that checks the code without running the tests fails for the mistake it is there for.
- **T92**: What no test can cover, such as a workflow or a configuration file, is checked with the tool that reads it, such as actionlint, and that tool is seen to catch a mistake made on purpose.
- **T4**: `main` accepts a pull request only when every job of CI that checks something has passed.
- **T6**: Each guard in the shared setup of the tests trips. It has no test of its own: a temporary test that should trip it is seen to fail, and is then deleted.
- **T7**: An error outside a test fails the run, wherever the tests run: an unhandled rejection, a throw in a timer, a throw in a hook. No setting and no helper swallows it.
- **T8**: The tests give the same result on another machine: with `TZ=America/New_York` and `TZ=Asia/Kolkata`, with `LANG=en_US.UTF-8` and `LANG=ja_JP.UTF-8`, and with a local file of settings that sets every one to another value.
- **T9**: Each time limit in CI fits the runs: the longest run that passed took at most two thirds of it, and a single test that hangs ends before the job does, with its name in the log. Every job has one.
  - (GitHub Actions): The limits are the `timeout-minutes` in the workflows, set from measured run times. Without one, a hung job fails only after GitHub's default of 6 hours.
- **T10**: What the tests and the dev server don't have, because it is only in the built app, is seen by something before a release.

## Unsteady and slow

Every test that waits or checks something about time, and every fix of an unsteady test.

- **T11**: [audit: needs CI's records or many runs] No test failed without a cause in the change: none failed and passed at the same commit, and none failed in a run whose branch touched neither it nor what it covers.
- **T93**: A test that was unsteady is steady because the cause is gone, not because it waits longer or is tried again. Whoever fixes it makes the failure happen first, then sees the fix remove it.
- **T13**: A test waits for the thing that it needs, not for a fixed time: for the end of an animation, or, to see that something hasn't happened yet, for a state that shows it, such as a request that waits for a lock. Every fixed wait is there because the length itself matters, such as the speed of a swipe, or belongs to a helper that says why.
- **T14**: A test that something does not happen would notice if it did. It still fails when the thing happens a moment later than usual, after a timer, a request or a notice. That code waits for something is tested with a fake that finishes only when the test releases it, and the state is checked before the release.
- **T15**: [audit: needs CI's records or many runs] The order makes no difference. In a file whose comments say that the order matters, a failure counts only when a likely change, not a test added at its end, runs into it.
- **T16**: No result depends on the date, on the time zone or on how fast the machine is: ask what the tests give at midnight, at the end of a month, on the day the clocks change and in another zone. A test of what is formatted for a time zone passes the zone.
- **T17**: [audit: needs CI's records or many runs] The slowest files and tests take their time for what they check: none could be five seconds shorter and check the same.
- **T18**: A test that waits for something fails within its time limit with a message that says what was missing, and the tests after it still pass. Where something tells that the wait is blocked, the test fails at once, not when its time is up.
  - (IndexedDB): A connection that waits for another to close says so with `blocked`: the test rejects on it.

## Fakes

Every test that replaces something, and the helpers that do.

- **T19**: Each thing that a test replaces is a boundary to the outside: the network, the storage, files, the clock, the address, a feature of the platform. The test of a caller then checks only the wiring: what it hands to the fake, and what it does with the answer.
  - (browsers): Layout, canvas, Service Workers and WebAssembly are features of the platform. A test may also replace a module that places elements in the page, and one that moves the focus or changes the screen in a part that the test doesn't render.
- **T20**: Each stand-in for a store starts in a state that the real one can have, tells the screen about the same changes, and its functions return what the real ones do. Where a comment says that something isn't covered, the test it points at covers it.
- **T21**: A stand-in follows the real thing when that changes: rename a member of each real store, and the type check stops at the stand-in, or a test fails.
- **T24**: The answers that tests give in the server's place are answers that the server gives: for each route the same status, headers and body. For one that something else gives, such as a proxy in between, a comment says what.
- **T25**: The helpers that make something fail do it as the real failure does: which error, at which moment, and what has been stored by then.
- **T27**: What the tests of the scripts give as a command's output is what that command prints, at the version in use: with no results, several, an error, and the exit code.
- **T110**: Where the code could ask a fake for the wrong thing, such as another address or command, the fake fails on what the test didn't prepare, or the test checks what was asked.
- **T22** (browsers): The stand-in for the browser does what browsers do, for all that the code relies on: when each event comes, in which order, what isn't delivered to the tab that sent it, what may throw. For each difference, a test in a real browser covers the code that meets it.

## Passing for the wrong reason

Every test that is added or changed, every file of code that is added or extracted, and the shared helpers of the tests.

- **T94**: Every test fails when the code that it covers is broken, also one without an assertion of its own, through its helper, its wait or a throw. Of a new test, this is seen: the code is broken on purpose, by hand or with a script, and the test fails. For the test of a fixed mistake, the break is the code from before the fix, and the failure shows that mistake.
- **T109**: The expected result of an existing test changes, also to a looser one, only because the behavior was meant to change, and the pull request names that behavior. The same holds for a test that goes, unless another item asks for it (T38, T40). Where only tests change, a check may also get stricter, or be mended by another of these items. The changed test is seen to fail as T94 asks of a new one.
- **T29**: A check inside a condition or a loop always runs: the list is never empty, and each branch is taken by a row of the test.
- **T30**: Each check that passes for many values names the value, or a wrong one can't get there.
- **T31**: A test that something is absent, empty or not called has another beside it, with the same setup, where it is there.
- **T32**: The expected value is written out, or comes from a constant, a limit or duration only as T97 says, and not from the function under test or a copy of its formula.
- **T33**: Doing nothing doesn't pass: what a test prepares differs from the result that it expects, and the values that it sends, restores and keeps differ from the defaults and from what is there without them, so that a field that is dropped on the way is noticed too. A test that something stays as it is is the exception.
- **T34**: The name of each test says the behavior, and the body checks exactly that: all that the name promises, both of them where a name holds two promises, and nothing that it leaves out.
- **T36**: A test of a failure checks which failure it was, and what is left afterwards.
- **T37**: Tests check behavior, not how it is built. They drive and check the code only through what it offers to the outside: the screen, the API, or what a module exports for its callers. They read no internal state, and check no class names, storage keys or values of `style`; they measure what shows (colors, sizes, results). Of a call, they check what it hands to a boundary (T19) or to the caller, as to a callback. That it came, or how often, they check only where it changes something outside the tested code, tells the caller something, or where the number or order of the calls matters. A check of how the code is built may guard a contract between parts, such as a stored value that the next version reads.
- **T38**: Of any two tests, and of any two rows of a table of test cases, each catches a break that the other doesn't. A caller's check of the wiring is the exception.
- **T39**: Each guard that a test switches off (a focus that may fall, a silenced warning, a type error let through) is still needed. The reason beside it holds.
- **T40**: Every test is about something the app still does. None only checks that something removed is gone.
- **T95**: A behavior that may be unwanted has no test until it is decided. An option that is built while its question is open has its tests all the same, since it ships if nobody answers otherwise; another answer changes them (T109). If a behavior stays that looks unwanted, its test states it as a rule, and a comment gives the reason.
- **T41**: Each file that decides something has a test file of its own or, where that is the language's way, as with unit tests in Rust, tests of its own inside it. They are written when the file is added or extracted. When code moves into a shared part, its tests move with it. Files with only types, constants or tables have none, and neither do helpers of tests, apart from those that T42 names.
- **T42**: Each shared helper of the tests is right by reading, is used, and does what its comment says. One that decides something has a test that would fail without it.

## How they are written

Every test that is added or changed.

- **T91**: Each test keeps every rule that the project has for its kind, also where no other item asks for them. Its name is in the [language](../working-rules/records.md#language) that the project gives test names, else in English.
- **T96**: Each behavior is tested at the lowest level that can show it: in a unit test when the code decides from its inputs, in an integration test when the behavior lies in what is stored, in a browser test when it lies in what the page shows.
- **T97**: A test uses the existing helpers, not a new one of its own or a formula typed again. A limit or duration whose number the test's name states stands in the body as that number too: with the constant there, the test passes when the constant is wrong. Every other one comes from the code's constant, not from a copied number, such as to move the clock on or to go one over the limit. Where the constant isn't exported, and A64 of `architecture` allows no export for tests alone, the number is written out.
- **T98**: A test touches nothing but its own. It reaches nothing outside this machine, such as a real account, a remote database or a deployed copy of the app, also not while the code that it covers is broken: breaks are made on purpose (T94). On this machine, it leaves what others share as it found it, such as the page, the storage, the clock and what it replaced.

## What a break must not get past

### What a device keeps and sends

- **T43**: Sending: the order, one sender at a time, what each answer does to the queued change, images that are asked for again.
- **T44**: Writing on the device: each change and its place in the outbox are one transaction, and a write that fails leaves neither.
- **T45**: Storing what is received: a change that isn't sent yet is kept, field by field; what was deleted stays deleted.
- **T46**: The device's database: rows and outbox entries as the last release stored them are read by a test.
  - (IndexedDB): The connection: a new version, a blocked one, one that is closed.
- **T47**: Requests: each status becomes the right kind of failure, each request carries what the server asks for, and gives up after its time.
- **T48**: When a device syncs: each thing that starts sending and receiving, the wait after a failure, and what stops it: hidden, signed out, outdated.
- **T49**: Versions and tabs: an old tab stops, says so and changes to the new version; other tabs are told only after a write.
- **T50**: Saving: a write that failed is tried again and never lost, and one tab at a time saves an edited text.
- **T51**: How the sync is going: each condition for each state that the notices show.
- **T52**: Signing in and out: when signing in is asked for, what signing out sends, asks and deletes, and in which order.
- **T54**: The names that devices already hold or that old and new versions share. When one changes, a test fails, or a comment at the name says what a change does.
- **T55**: The entries and their groups: adding, the wait before saving, leaving, the trash, undoing, restoring, deleting for good, the order, and what arrives meanwhile.
- **T53** (Service Worker): The Service Worker: the background sending, what it does when that fails, which requests it answers from its cache, and that a new version waits.

### The server

- **T56**: Every write: a request that comes twice, and one that another device's change came before.
- **T57**: What devices write and ask for: each field that is written, kept or refused, what a deletion empties, and what a device asks for since the last time.
- **T58**: Checking what is sent: each limit, on both sides of it.
- **T59**: The sign-in: every route without one, with an expired and with an ended one; each attribute of the cookie; signing out.
- **T60**: The limit on wrong sign-ins: the count, the time, whom it counts for, and what a successful one does to it.
- **T61**: The check of the version: an old one is refused before anything is read or written, on every route it covers.
- **T62**: Images: what may be stored and read, the headers of an answer, and which images the daily job deletes and leaves.
- **T63**: Scheduled jobs: what is old enough to be deleted, a job that fails while the others go on, and a trigger that nothing handles.
- **T64**: The public API: the token, each parameter alone and combined, the fields of each answer, and moving to the trash. A field renamed or taken out of an answer fails a test, also when the description of the API is generated again.
- **T65**: What a client and the logs get to see of an unknown address and of an error. No submitted value is in either.
- **T66**: Migrations: the test that applies them fills every table and column that the last release has.

### What the app shows

The markup counts as code: conditions, attributes and handlers.

- **T67**: The frame of the app and its start: each part that is shown, when, and what it is handed.
- **T68**: Writing an entry: when it is added, what stays in the field, the shortcuts, the limit. Drafts: what is kept over other screens and reloads, taking over what a closed tab left, two tabs.
- **T69**: The text of an entry: showing, editing, leaving, one that was emptied, one that changes or goes meanwhile, folding.
- **T70**: Links in a text: which letters are a link, what opens, and where the underline and the bubble are.
- **T71**: The history of an edit, and every key handler: undoing, redoing, and a key that belongs to an IME, in the order of events of Chrome and of Safari.
- **T72**: The lists: the first, the last and the next step, and what is chosen when an entry goes.
- **T73**: The groups of entries: adding, renaming, deleting with its confirmation, one that another device deleted, and the names that are refused.
- **T74**: Attaching images: every way to attach, the limits on number and size, the location that is removed from a photo, a file that isn't an image, leaving while images are made smaller.
- **T75**: Showing images: one that comes late, never or after its card is gone.
- **T76**: The image viewer: opening, moving, zooming, each way of closing, saving a file.
- **T77**: Getting around: each address, back and forward, the drawer, the menu, and which layer Esc and back close.
- **T78**: The forms, buttons and notices on signing in, syncing and storage: when each shows, when it goes, and what pressing it does while it is busy.
- **T79**: What several parts of the app share keeps its promise for everyone who uses it.
- **T80**: Using the app without seeing it or without a mouse: each action by keyboard, where the focus is after it, and what screen readers are given: each `aria-` attribute, role, label and live region, and each call that moves the focus.
- **T81**: The styles: each color that is measured against fixed values, such as a contrast, in every theme; both sides of each width where the layout changes; the touch size; and the settings for reduced motion.

### The build and the scripts

- **T82**: The build: each setting in every place that uses it, the name of the build, the licenses.
- **T83**: The scripts that deploy and update: each command that fails stops what comes after it, in the right order, with an exit code that says so.
- **T84**: The other scripts: each choice between two ways, and what is put back after a failure or Ctrl-C.
- **T87**: The tests about the repository itself: each finds the case that it is there for. The lists of exceptions in them hold only what still exists and still needs it.

### Everywhere

Every change to code that a test can cover, also one without a test.

- **T99**: Every branch has a test that fails when it is removed: each `if`, early return, `catch` and status code. Of a change, take each branch that it adds or alters.
- **T88**: Edge values: empty, one, the limit, one over the limit, missing fields, duplicates. Of the limits, take every comparison with a constant that holds a limit, a step or a time.
- **T89**: Failure paths: network errors, the answers 400, 401, 409 and 5xx, a write that the storage refuses, storage that is blocked. Take every `catch` and `finally`.
- **T90**: Timing: what happens while something is pending, and when it is repeated or arrives out of order. Take every line that stops or outdates what is still under way (a timer, a request, an observer, a listener), where something late could then reach the person.
- **T100**: Old versions and other tabs: where a change touches what is stored, a lock, what tabs tell each other or the API, a test has the last release's version on the other side. For all of these but the API, another test has a second tab there.
