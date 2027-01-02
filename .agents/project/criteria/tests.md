# Tests: Meep

The square brackets give where Meep's documents say more about a group. The helpers of the tests are in the `test/` folders (`src/test/`, `shared/test/`, `worker/test/`, `scripts/test/`), and [TESTING.md](../../../docs/TESTING.md) says which to use.

From T43 on, files named without another word are where most of the code that the item asks about stands. What does the same job elsewhere counts too, such as `shared/take-up-just-typed.ts` for T50 and `worker/log-failure.ts` for T65. The server is the Worker, whose code is in `worker/`, the entries are memos, and their groups are categories.

## What runs

[[Test levels](../../../docs/TESTING.md#test-levels) in TESTING.md, [Tests and checks](../../../docs/CONTRIBUTING.md#tests-and-checks) in CONTRIBUTING.md, `.github/workflows/ci.yml`.] `tests/vitest.config.test.ts` checks on every change that each test file belongs to exactly one project.

- **T3** (Meep): The steps are those of the job `static`. Each gets a mistake of its own, such as: a fixup commit on a branch that `git merge --no-ff` brought in, wrong formatting, a type error in each folder that has a `tsconfig.json`, one in `src/`, `sw/`, `shared/` and `worker/` that only a `tsconfig.shipped.json` refuses, a Svelte warning, a column without its migration, a change to a released migration, an invalid `openapi.yml`, a workflow with a wrong expression, a build that can't resolve an import, a button renamed in the app but not in the tools that the audits share.
- **T6** (Meep): The guards are the focus that falls to `body`, a Svelte warning, and the resets of the storage, the theme, the viewport and the mouse.
- **T8** (Meep): The local file of settings is `app.config.local.ts`. For the time zone and the language, the Node.js projects are enough.

## Fakes

[[What to fake](../../../docs/TESTING.md#what-to-fake) in TESTING.md.]

- **T19** (Meep): Meep's own modules that count as boundaries are those that "What to fake" lists. One that moves the focus in a part that isn't rendered is, in the test of a single card, the card list's focus.
- **T20** (Meep): The stand-ins are those in `src/test/`, and each that a test writes for itself (`vi.mock` of a store).
- **T22** (Meep): The stand-ins are `stubBrowser` (`src/test/browser.ts`) and everything else that a test puts in the browser's place, with `vi.stubGlobal`, `vi.spyOn` or otherwise. The tests in a real browser are those of the project `browser`.
- **T23** (Meep): What the code relies on in IndexedDB is the same in fake-indexeddb: when a transaction commits by itself, an aborted write, a blocked upgrade, a connection that the browser closes. Go through what `shared/db/` relies on by its comments.
- **T24** (Meep): The answers are in `shared/test/server.ts` and the tests of `shared/api.ts`.
- **T25** (Meep): Compare `failNextWrite` and `failWrites` with a full storage, and the fake requests with a lost connection and one that runs out of time.

## Passing for the wrong reason

[[Checking that a test catches a break](../../../docs/TESTING.md#checking-that-a-test-catches-a-break) in TESTING.md.]

- **T37** (Meep): The contracts are `data-memo-id` and the stored values.
- **T30** (Meep): The class of a text that only a screen reader gets is `sr-only`.

## How they are written

[TESTING.md.]

- **T91** (Meep): The rules are those of TESTING.md and the criteria on [refactoring](../../skills/criteria/refactoring.md) and, for what stands in several files, on [architecture](../../skills/criteria/architecture.md#written-twice). Broken most easily: a test's name and comments are in the [language](../../../docs/CODE.md#language) that CODE.md gives them, and name no CSS class (C45 of `refactoring`).
- **T97** (Meep): The units of time are in `shared/time.ts`.
- **T102** (Meep): Where the tests aren't among Tailwind's sources, classes written only in them aren't in the CSS: elements that tests create are styled with `style`.

## What a break must not get past

### What a device keeps and sends

[[Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync), the [hard rules](../../../AGENTS.md#hard-rules).]

- **T43** (Meep): `shared/send.ts`.
- **T44** (Meep): `shared/db/`.
- **T45** (Meep): `shared/db/received.ts`. The received number is stored together with what was received.
- **T46** (Meep): `shared/db/connection.ts`.
- **T47** (Meep): `shared/api.ts`.
- **T48** (Meep): `src/lib/sync/sync.ts`.
- **T49** (Meep): `src/lib/sync/update.ts`, `other-tabs.ts`, `close-when-outdated.svelte.ts` and `shared/build.ts`.
- **T50** (Meep): `src/lib/storage/`.
- **T51** (Meep): `src/lib/sync/sync-status.svelte.ts` and `first-receipt.svelte.ts`.
- **T52** (Meep): `src/lib/auth/session.svelte.ts`, `sign-out.ts` and `unfinished-sign-out.ts`.
- **T53** (Meep): `sw/`.
- **T54** (Meep): The names are those that `src/lib/storage/names-on-devices.integration.test.ts` doesn't write out: the channels, the hidden username `meep` that password managers keep, and any added since.
- **T55** (Meep): `src/lib/memos/memos.svelte.ts` (with `undo-offer/`) and `src/lib/categories/categories.svelte.ts`.

### The server

[[Server](../../../docs/ARCHITECTURE.md#server), `/api/v1` in the [hard rules](../../../AGENTS.md#hard-rules).]

- **T56** (Meep): `worker/synced.ts` and `worker/seq.ts`. Look also at the number that every write raises together with the change.
- **T57** (Meep): `worker/app/memos.ts`, `worker/app/categories.ts` and `worker/app/changes.ts`. A device asks for what changed since a number.
- **T58** (Meep): `worker/validate.ts` and the schemas. A 400 only for what can never succeed.
- **T59** (Meep): `worker/app/auth.ts`, `worker/secret.ts` and `worker/app/index.ts`.
- **T60** (Meep): `worker/app/sign-in-throttle.ts` and `worker/app/source-key.ts`.
- **T61** (Meep): `worker/app/build-check.ts`.
- **T62** (Meep): `worker/app/images.ts`, `worker/image-keys.ts` and `worker/image-cleanup.ts`.
- **T63** (Meep): `worker/trash.ts` and `scheduled` in `worker/index.ts`.
- **T64** (Meep): `worker/v1/`. The description is `openapi.yml`.
- **T65** (Meep): `worker/index.ts`.
- **T66** (Meep): `migrations/` and `worker/schema.ts`. The test is `worker/migrations.integration.test.ts`.

### What the app shows

[[Interaction and accessibility](../../../docs/UI.md#interaction-and-accessibility) and the rest of UI.md.]

- **T67** (Meep): `src/App.svelte`, `src/start.ts` and `src/main.ts`.
- **T68** (Meep): `src/lib/memos/MemoForm.svelte` and `src/lib/ui/TooLongAlert.svelte`; `drafts.svelte.ts` for the drafts. Look also at a draft whose category is deleted.
- **T69** (Meep): `src/lib/memos/card/`.
- **T70** (Meep): `src/lib/memos/card/link/`.
- **T71** (Meep): `src/lib/memos/edit-history.svelte.ts`, and the key handlers in `src/`.
- **T72** (Meep): The lists in `src/lib/memos/` (`list/`, `TypedMemoGone`, `undo-offer/UndoTrash`, `undo-offer/UndoRemoveImages`, `card-list-focus.ts`).
- **T73** (Meep): `src/lib/categories/`.
- **T74** (Meep): `src/lib/images/attach/`, `resize.ts` and `src/lib/memos/card/card-attachments.ts`.
- **T75** (Meep): `src/lib/images/load.ts`, `loaded-image.svelte.ts` and the thumbnails.
- **T76** (Meep): `src/lib/images/viewer/`.
- **T77** (Meep): `src/lib/nav/`.
- **T78** (Meep): `src/lib/auth/`, `src/lib/sync/` and `src/lib/storage/`.
- **T79** (Meep): `src/lib/ui/`, `src/lib/focus/`, `src/lib/theme/` and the files directly in `src/lib/`.
- **T81** (Meep): `src/app.css` and `index.html`, and each component whose layout or colors differ by width or theme. The colors are those that need a contrast (`accessibility` 1.4.3, 1.4.11).

### The build and the scripts

[[Scripts](../../../docs/CODE.md#scripts), [Settings](../../../docs/ARCHITECTURE.md#settings).]

- **T82** (Meep): `vite/`, `vite.config.ts` and `cloudflare.config.ts`. The settings are a self-hoster's.
- **T83** (Meep): `scripts/deploy.ts` and `scripts/update.ts`.
- **T84** (Meep): The other files of `scripts/`, and those of `.agents/project/*/scripts/`.
- **T85** (Meep): `.agents/skills/work-issue/scripts/`: what it refuses to touch (a locked worktree, uncommitted changes, someone else's commits), and what it reports when CI didn't pass. `.agents/skills/review-pr/scripts/`: that no heading goes unanswered, and that no item without a mark for the audits is left out without a word. `.agents/skills/merge-pr/scripts/`: that nothing is merged but the approved content, after CI passed on it together with the present default branch, and that the last line says what came of it. `.agents/skills/work-milestone/scripts/`: that nothing that happened between two runs goes unsaid, also after a failure.
- **T86** (Meep): `.agents/skills/*/scripts/` of the audits, and `.agents/stacks/*/scripts/`: a function that makes something fail does so, and a script that finds nothing because it couldn't look says that instead.
- **T87** (Meep): `tests/`, `scripts/run-directly.test.ts`, `.agents/sides.test.ts` and the tests directly in `.agents/skills/`.

### Everywhere

- **T88** (Meep): In `shared/`, `src/`, `sw/` and `worker/`, the constants named `MAX_`, `MIN_`, `…_LIMIT`, `STEP` and `…_MS`, and those with another name, such as `TRASH_DAYS`, `MEMOS_PER_PAGE` and `SLOP_PX`.
- **T89** (Meep): In `src/`, `shared/`, `sw/` and `worker/`.
