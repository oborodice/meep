# Architecture: Meep

The document on the architecture is [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md). The parts are the top-level folders, and what the runtimes share is in `shared/`, with the types of the bodies in `shared/api.ts`. The server is the Worker, with its entry in `worker/index.ts` and the schema of its database in `worker/schema.ts`.

The app's API is `/api/app` (`worker/app/`); the public one is `/api/v1` (`worker/v1/`), and its description is `openapi.yml`, generated from the code. The entries are memos and categories. The settings are in `app.config.ts`, and the local file of settings is `app.config.local.ts`.

## Which part depends on which

From [Where code goes](../../../docs/ARCHITECTURE.md#where-code-goes). On every change, `.oxlintrc.json` already refuses the imports that ARCHITECTURE.md rules out (but not the rule on what belongs to no feature, A3), `fetch` and `indexedDB` under their bare names, `reload` on any object, Node.js's modules and globals in `worker/` outside its tests, and files that import each other in a circle (A4). It doesn't see `fetch` and `indexedDB` through an object, such as `window.fetch`: those are in A19. What it doesn't see of Node.js is in A8.

- **A1** (Meep): The rules in `.oxlintrc.json` cover what ARCHITECTURE.md says, apart from the rule on what belongs to no feature (A3), and what [Conventions](../../../docs/CODE.md#conventions) says about Node.js in `worker/`.
- **A3** (Meep): The server's entry is `worker/index.ts`. Folders that others build on are also `worker/` itself, whose files other than the entry and the daily jobs are the base of these jobs and the APIs, and `working-rules/scripts/`, `audit/scripts/` and `stacks/*/scripts/`, for the skills. What belongs to no feature (`src/lib/ui/`, `src/lib/focus/`, the files directly in `src/lib/`) keeps to the rule in ARCHITECTURE.md, which lint doesn't check.
- **A8** (Meep): In `worker/`, there is nothing of Node.js in a form that neither the type check nor lint sees, such as `globalThis.process` or `import.meta.dirname`. In the tests of `worker/` neither sees any: there, Node.js is taken as [Conventions](../../../docs/CODE.md#conventions) says.
- **A10** (Meep): The helpers sit in the `test/` folders, and none stands outside one. Whose tests import a helper decides its folder. "Where code goes" says where each test sits.
- **A64** (Meep): A function of an audit skill may be named by that skill's documents instead. An export that only tests use is a value that they [may not copy](../../skills/criteria/tests.md#how-they-are-written) (`tests` T97), or a function of a [script](../../../docs/CODE.md#scripts) that decides something.

## Packages: adding, raising and removing them

- **A70** (Meep): `node scripts/package-facts.ts <name>` prints what can be looked up, also for A71 (of the packages that it brings along, only the direct ones) and the version for A72. The rest is to judge by reading: whether its interface is small, where it runs (such as the Service Worker or the Workers runtime), whether it does the job of a tool that the project has, and whether it makes the code simpler.
- **A9** (Meep): The commands are also in `lefthook.yml` and in the workflows.

## Where code sits

From [Where code goes](../../../docs/ARCHITECTURE.md#where-code-goes).

- **A11** (Meep): `shared/` holds no validation beyond the limits and small checks.
- **A66** (Meep): [audit: Conventions] Files are named, and `shared/` is imported, as [Conventions](../../../docs/CODE.md#conventions) says.
- **A74** (Meep): "Where code goes" gives each feature in `src/lib/` a folder of its own.
- **A15** (Meep): Such questions are: is this memo empty, in this category, too long, unsent; is the device signed in, outdated, offline; is this the frontmost layer.
- **A16** (Meep): Each file of the skills sits [where it goes](../../skills/working-rules/where-rules-go.md#where-the-files-of-the-skills-go). What anyone working on the project could use is in `scripts/`.

## One way in: the network, the storage, the shared helpers

From [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync), [Server](../../../docs/ARCHITECTURE.md#server) and [Conventions](../../../docs/CODE.md#conventions).

- **A20** (Meep): A component leaves the storage, the network and the outbox to a store or to another function outside it. From the files in `shared/` that reach these (such as `shared/db.ts`), also through a file that only passes them on, a `.svelte` file imports types and constants at most.
- **A21** (Meep): Wherever the device's copy of a memo, a category or a memo's image is written: what the person did is queued in the same transaction; a function that stores what was received says so and queues nothing.
- **A22** (Meep): That the device is offline only shows something, decides when to send or receive, or makes one of the two exceptions in "Client data and sync", however the code learns of it: from `navigator.onLine`, the `online` and `offline` events, or a state made from them.
- **A23** (Meep): The names of the keys and what they hold keep the rule on `localStorage` in "Client data and sync".
- **A24** (Meep): D1 is reached only through Drizzle: look for `.prepare(`. The server's entry makes one Drizzle object for each request and each run of the daily jobs. All other code, tests aside, works with the one that it is handed, and with the bindings and secrets that it is handed: it makes none (`drizzle(`) and fetches none by itself (an import from `cloudflare:workers`).
- **A25** (Meep): The body for a wrong passphrase means something else than the one for a missing sign-in.
- **A26** (Meep): The helpers are all that `docs/` gives for a job, such as `observeNear`, `isImeKey`, `hasFinePointer`, `IconButton`, `Icon`, `LiveRegion` and `LOCALE`. Go through UI.md, CODE.md and ARCHITECTURE.md for the others, and for each search for the job done by hand. Those for tests belong to T97 of `tests`.

## Written twice

- **A27** (Meep): The end of `main` in a script is the form that [Scripts](../../../docs/CODE.md#scripts) asks for.
- **A28** (Meep): Look at whatever there are two of: the kinds of data (memos and categories, in the stores, the Worker and the outbox), the places where a memo is shown or written (the card in the list and the one in the trash, the composer and a card), the APIs, the daily jobs, and what the page and the Service Worker both do.
- **A30** (Meep): Look also for what a command or a document repeats from a configuration file, such as the local D1's ID.

## A change, tried out

- **A33** (Meep): The field goes from where it is typed to the device, the outbox, the Worker, D1 and another device. An entry from before the update is a row that the device holds, a change that waits in the outbox, a half-written memo, text kept right before closing, or a row in D1. What is lost when one lacks the field stands in [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync).
- **A35** (Meep): Take a screen beside 「ゴミ箱」, and add a kind to `Route`.
- **A40** (Meep): Take a third kind of synced data, beside memos and categories.

## Settings and configuration

From [Settings](../../../docs/ARCHITECTURE.md#settings).

- **A42** (Meep): Search the code, the scripts and the build for `Meep` and `meep`: each is a setting's default, a name that [the hard rules](../../../AGENTS.md#hard-rules) or ARCHITECTURE.md keep, or the project's own name. Try it with another `resourceName`.
- **A48** (Meep): `npm run check` runs the type check. The types of the DOM reach only what runs in a page alone, and the skills' scripts, which hand functions to a page. So they don't reach `shared/`. Those of Node.js reach only what runs there (in `worker/` they come in with the tests' types and through `cloudflare.config.ts`, so lint refuses their use: A8). What the app, the Service Worker and the Worker ship is also in a `tsconfig.shipped.json`, which alone sets `noUncheckedIndexedAccess`.
- **A49** (Meep): The versions are those that [Requirements](../../../docs/INSTALL.md#requirements) promises. Look at Tailwind's defaults too.
- **A50** (Meep): Node.js is in `mise.toml`, and the workflows use the same. The tools that no bot raises are those in `mise.toml`, and mise itself in the workflows. DEPENDENCIES.md says which packages [have to go together](../../../docs/DEPENDENCIES.md#updating), and a new version waits as long as A72 says.
- **A51** (Meep): The Service Worker leaves alone what its `denylist` names.

## What was promised

From the [hard rules](../../../AGENTS.md#hard-rules) and [Updating](../../../docs/INSTALL.md#updating). On every change, CI already refuses a released migration that is rewritten or removed, and tests hold the stored rows, `DB_VERSION` and most [names on devices](../../../AGENTS.md#hard-rules).

- **A54** (Meep): Until 1.0, a change that breaks this item, A55 or A56 is right when it keeps to the [hard rule](../../../AGENTS.md#hard-rules) on `/api/v1`.
- **A56** (Meep): Look also at what counts as in the trash or uncategorized.
- **A59** (Meep): Nothing outside the app is told to use `/api/app`, and the app itself doesn't use `/api/v1`: read what tells people how to use the API, such as INSTALL.md and the API's description, and what the app requests.
- **A60** (Meep): The migrations added since a release only add. The test that fills the tables (`worker/migrations.integration.test.ts`) notices no loss in what came after `FILLED_AFTER`: look at those tables and columns yourself. Whether the running version can still write is K26 of `audit-operations`. Those that Drizzle generated are as it wrote them.
- **A61** (Meep): Of the names on a device, look at those that these tests don't write out.
- **A62** (Meep): If `DB_VERSION` was raised since a release, say why the code couldn't read the old shape next to the new one.
- **A63** (Meep): Look also at where images lie in R2, the counter's name in D1, and the database and bucket names made from `resourceName`.
