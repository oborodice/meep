# Architecture: Meep

The document on the architecture is [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md). The parts are the top-level folders, and what the runtimes share is in `shared/`, with the types of the bodies in `shared/api.ts`. The server is the Worker, with its entry in `worker/index.ts` and the schema of its database in `worker/schema.ts`. The app's API is `/api/app` (`worker/app/`); the public one is `/api/v1` (`worker/v1/`), and its description is `openapi.yml`, generated from the code. The entries are memos. The settings are in `app.config.ts`, and the local file of settings is `app.config.local.ts`.

## Which part depends on which

From [Where code goes](../../../docs/ARCHITECTURE.md#where-code-goes). On every change, `.oxlintrc.json` already refuses the imports that ARCHITECTURE.md rules out (but not those of A5), `fetch` and `indexedDB` under their bare names, `reload` on any object, and Node.js's modules and globals in `worker/` outside its tests. It doesn't see `fetch` and `indexedDB` through an object, such as `window.fetch`: those are in A19. What it doesn't see of Node.js is in A8.

- **A1** (Meep): The rules in `.oxlintrc.json` cover what ARCHITECTURE.md says, apart from the rule of A5, and what [Conventions](../../../docs/CODE.md#conventions) says about Node.js in `worker/`.
- **A3** (Meep): Of the files directly in `worker/`, only `worker/index.ts` imports from `worker/app/`, `worker/v1/` or a scheduled job.
- **A5** (Meep): [audit: Where code goes] What belongs to no feature (`src/lib/ui/`, `src/lib/focus/`, the files directly in `src/lib/`) keeps to the rule in ARCHITECTURE.md.
- **A7** (Meep): The files are those in `src/`, `shared/` and `worker/`.
- **A8** (Meep): In `worker/`, there is nothing of Node.js in a form that neither the type check nor lint sees, such as `globalThis.process` or `import.meta.dirname`. In the tests of `worker/` neither sees any: there, Node.js is taken as [Conventions](../../../docs/CODE.md#conventions) says.
- **A10** (Meep): The helpers sit in the `test/` folders, and none stands outside one. "Where code goes" says where each test sits.
- **A64** (Meep): A function of an audit skill may be named by that skill's documents instead. An export that only tests use is a value that they [may not copy](../../skills/criteria/tests.md#how-they-are-written) (`tests` T97), or a function of a [script](../../../docs/CODE.md#scripts) that decides something.

## Packages: adding, raising and removing them

- **A70** (Meep): `node scripts/package-facts.ts <name>` prints what can be looked up, also for A71 (of the packages that it brings along, only the direct ones) and the version for A72. The rest is to judge by reading: whether its interface is small, where it runs (such as the Service Worker or the Workers runtime), whether it does the job of a tool that the project has, and whether it makes the code simpler.

## Where code sits

From [Where code goes](../../../docs/ARCHITECTURE.md#where-code-goes).

- **A11** (Meep): What `shared/db.ts` offers may stay too, since it is the only entry to its data. `shared/` holds no validation beyond the limits and small checks.
- **A66** (Meep): [audit: Conventions] Files are named, and `shared/` is imported, as [Conventions](../../../docs/CODE.md#conventions) says.
- **A74** (Meep): "Where code goes" gives each feature in `src/lib/` a folder of its own.
- **A15** (Meep): Such questions are: is this memo empty, in this category, too long, unsent; is the device signed in, outdated, offline; is this the frontmost layer.
- **A16** (Meep): [audit: Where code goes] A skill's `scripts/` holds only what relies on that skill, though what another skill only runs may stay there too. What two skills import is in `audit/scripts/` or `scripts/`, and what anyone working on the project could use is in `scripts/`.
- **A17** (Meep): For each helper in a `test/` folder, see whose tests import it: that decides its folder.

## One way in: the network, the storage, the shared helpers

From [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync), [Server](../../../docs/ARCHITECTURE.md#server) and [Conventions](../../../docs/CODE.md#conventions).

- **A20** (Meep): From `shared/db.ts`, `shared/api.ts` and `shared/send.ts`, a `.svelte` file imports types and constants at most.
- **A21** (Meep): Of the exported functions of `shared/db.ts` that write: what the person did is queued in the same transaction; the ones that store what was received say so and queue nothing.
- **A22** (Meep): Every use of `navigator.onLine` and of the `online` state only shows something, decides when to send, or ends signing out.
- **A23** (Meep): The names of the keys and what they hold keep the rule on `localStorage` in "Client data and sync".
- **A24** (Meep): Drizzle is used on `c.var.db`, or on the one that `scheduled` makes. R2 is reached through the binding that the code is handed. Look also for `env.DB` elsewhere, and a binding imported from `cloudflare:workers`.
- **A25** (Meep): The 400 comes from `invalidRequest`, the 401 from one body, the 404 and 500 from `worker/index.ts`.
- **A26** (Meep): The helpers are those that `docs/` names: `observeNear`, `isImeKey`, `hasFinePointer`, `IconButton`, `Icon`, `LiveRegion`, `LOCALE`.

## Written twice

- **A27** (Meep): The end of `main` in a script is the form that [Scripts](../../../docs/CODE.md#scripts) asks for.
- **A28** (Meep): Look at memos and categories (the stores, `worker/app/`, the outbox), the card in the list and the one in the trash, the composer and a card, the app's API and `/api/v1`.
- **A30** (Meep): Look also for the local D1's ID.

## A change, tried out

- **A33** (Meep): The type is `Memo` in `shared/memo.ts`. The field goes from the composer to the device, the outbox, the Worker, D1 and another device. A memo from before the update is a row that the device holds, a change that waits in the outbox, or a row in D1.
- **A35** (Meep): Take a screen beside 「ゴミ箱」, and add a kind to `Route`.
- **A36** (Meep): The route refuses an old version too.
- **A37** (Meep): Without the token it answers 401. The tests notice when `openapi.yml` isn't generated again.
- **A40** (Meep): Take a third kind of synced data, beside memos and categories.

## Settings and configuration

From [Settings](../../../docs/ARCHITECTURE.md#settings).

- **A42** (Meep): Search the code, the scripts and the build for `Meep` and `meep`: each is a setting's default, a name that [the hard rules](../../../AGENTS.md#hard-rules) or ARCHITECTURE.md keep, or the project's own name. Try it with another `resourceName`.
- **A48** (Meep): `npm run check` runs the type check. There is no DOM in `shared/`, `sw/` or `worker/`, and no Node.js in `src/`, `shared/` or `sw/`. What `src/`, `sw/`, `shared/` and `worker/` ship is also in one of the three `tsconfig.shipped.json`, which alone set `noUncheckedIndexedAccess`.
- **A49** (Meep): The versions are those that [Requirements](../../../docs/INSTALL.md#requirements) promises.
- **A50** (Meep): DEPENDENCIES.md says which packages [have to go together](../../../docs/DEPENDENCIES.md#updating), and a new version waits as long as A72 says.
- **A51** (Meep): The app's own screens are in `routes.ts`.

## What was promised

From the [hard rules](../../../AGENTS.md#hard-rules) and [Updating](../../../docs/INSTALL.md#updating). On every change, CI already refuses a released migration that is rewritten or removed, and tests hold the stored rows, `DB_VERSION` and most [names on devices](../../../AGENTS.md#hard-rules).

- **A54** (Meep): Until 1.0, a change that breaks this item, A55 or A56 is right when it keeps to the [hard rule](../../../AGENTS.md#hard-rules) on `/api/v1`.
- **A56** (Meep): Look also at what counts as in the trash or uncategorized.
- **A59** (Meep): Nothing outside the app is told to use `/api/app`, and the app itself doesn't use `/api/v1`: read the README, INSTALL.md and what the app requests.
- **A60** (Meep): The migrations added since a release only add, also to the tables and columns that come after `FILLED_AFTER` in `worker/migrations.integration.test.ts`. Whether the running version can still write is K26 of `audit-operations`. Those that Drizzle generated are as it wrote them.
- **A61** (Meep): Of the names on a device, look at those that these tests don't write out.
- **A62** (Meep): If `DB_VERSION` was raised since a release, say why the code couldn't read the old shape next to the new one.
- **A63** (Meep): Look also at where images lie in R2, the counter's name in D1, and the database and bucket names made from `resourceName`.
