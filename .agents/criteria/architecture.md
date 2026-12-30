# Architecture

The items are Meep's own. Each group names the document or reference it comes from. "The script" is the one named above the group; it prints what is there, and the item says what is right.

## Which part depends on which

From [Where code goes](../../docs/ARCHITECTURE.md#where-code-goes). [`dependencies.ts`](../skills/audit-architecture/scripts/dependencies.ts) prints the imports. On every change, `.oxlintrc.json` already refuses the imports that ARCHITECTURE.md rules out (but not those of A5), `fetch` and `indexedDB` under their bare names, `reload` on any object, and Node.js's modules and globals in `worker/` outside its tests; don't look for those again. It doesn't see `fetch` and `indexedDB` through an object, such as `window.fetch`: those are in A19. What it doesn't see of Node.js is in A8.

- **A1**: The rules in `.oxlintrc.json` still cover everything that ARCHITECTURE.md says about imports and entry points, apart from the rule of A5, and what [Conventions](../../docs/CODE.md#conventions) says about Node.js in `worker/`. Take each folder, package and scheduled job that exists now, and find the entry that covers it. [`lint-gaps.ts`](../skills/audit-architecture/scripts/lint-gaps.ts) tries the imports out and prints which ones pass: judge which of them should have been refused. It doesn't try the entry points (`fetch`, `indexedDB`, `reload`) or, of Node.js, the globals and the modules without `node:` (`"fs"`). A later entry replaces an earlier one that sets the same rule for the same file: look for a file that loses a rule this way, and for an exception that is no longer needed or lets through more than it is there for. Take out the exceptions one at a time and run `npx oxlint`: an exception is needed when something is then reported, and should let through only that.
- **A2**: For each arrow between top-level folders that ARCHITECTURE.md doesn't describe, a comment at the import, or at what is imported, says why; and what is imported loads and passes its type check in both environments.
- **A3**: Of the files directly in `worker/`, only `worker/index.ts` imports from `worker/app/`, `worker/v1/` or a scheduled job.
- **A4**: Where files import each other in a circle, no value is read before it is set, whichever of the files is loaded first. Go through each circle that the script prints.
- **A5**: What belongs to no feature (`src/lib/ui/`, `src/lib/focus/`, the files directly in `src/lib/`) keeps to the rule in ARCHITECTURE.md. Follow each arrow from these files to a feature's folder to its end.
- **A6**: Two feature folders that import each other do so for different jobs. For each such pair in `src/lib/`, name what goes each way; it is wrong when the same data or decision goes back and forth, so that neither side can be understood or changed alone.
- **A7**: Loading a file starts nothing that its importers don't expect. List what each file in `src/`, `shared/` and `worker/` does when it is merely imported (opens the storage, reads `localStorage`, adds a listener, takes a lock, starts a timer), and follow who imports it: no import only for a type, a constant or a small function sets it off in a runtime or at a moment where it fails or does something twice.
- **A8**: Each runtime uses only packages that run there and are meant for it: no build or test tool in any of them, and in `worker/` nothing of Node.js in a form that neither the type check nor lint sees, such as `globalThis.process` or `import.meta.dirname`. In the tests of `worker/` neither sees any: search them for Node.js that isn't taken as [Conventions](../../docs/CODE.md#conventions) says.
- **A9**: Every package in `package.json` is used: by an import, a command in `package.json`, `lefthook.yml` or a workflow, a configuration file or the CSS. Every package that is imported is listed there. Each still meets what [Adding a package](../../docs/DEPENDENCIES.md#adding-a-package) asks: `node scripts/package-facts.ts <name>` prints what can be looked up.
- **A10**: No code outside the tests imports from a `test/` folder, and no test helper stands outside one. Each test sits in the folder that "Where code goes" gives it.
- **A64**: Each file and export that "Files that no code imports" and "Exports that no other code imports" print is needed. A file is named by `index.html`, a configuration or a command, and a function of an audit skill by that skill's documents. An export that only tests use is a value that they [may not copy](../../docs/TESTING.md#values-and-comparisons), or a function of a [script](../../docs/CODE.md#scripts) that decides something. What only its own file uses isn't exported, and what nothing uses goes.

## Where code sits

From the same section, and [Code](../../docs/REVIEWING.md#code) in REVIEWING.md: file boundaries and folders. The script is `dependencies.ts` again.

- **A11**: Find what in `shared/` no second runtime needs. Follow a name that only `shared/` itself uses to who uses that. A constant may stay beside its fellows, such as one limit among several, and so may what `shared/db.ts` offers, since it is the only entry to its data. It holds no validation beyond the limits and small checks.
- **A12**: The reverse: nothing that two runtimes need is written in each of them, or imported from one runtime's folder by another.
- **A13**: Go through "Files that only one other folder imports": a file is in the wrong place when it holds nothing of its own folder's concern, so that whoever changes the importing feature wouldn't look there.
- **A65**: Look for a function that reads several fields of what another file holds, or changes it step by step, and uses little of its own file: it belongs beside that data. One that brings together the data of several files, or only shows it, is right where it is.
- **A66**: Files are named as "Names" in [Code](../../docs/REVIEWING.md#code) and [Conventions](../../docs/CODE.md#conventions) say, and `shared/` is imported as the latter says: `git ls-files '*.svelte' '*.ts'` lists the names, and `git grep -nE '"(\.\./)+shared/' -- '*.ts' '*.svelte'` prints imports by another path.
- **A14**: No subfolder holds a single file, unless ARCHITECTURE.md puts it there. In each folder that [`measure.ts`](../skills/audit-refactoring/scripts/measure.ts) lists as large, each group that "Folders" in [Code](../../docs/REVIEWING.md#code) gives a subfolder has one: write down the groups, each with its files.
- **A15**: A decision that several features ask for is made in one file. List the questions that code outside one feature asks (is this memo empty, in this category, too long, unsent; is the device signed in, outdated, offline; is this the frontmost layer), and find where each is answered: one function for each, that all of them call.
- **A16**: A skill's `scripts/` holds only what relies on that skill. What two skills import is in `audit/scripts/` or `scripts/`, and what anyone working on the project could use is in `scripts/`.
- **A17**: For each helper in a `test/` folder, see whose tests import it: that decides its folder. No two of these folders hold a helper for the same job.
- **A18**: Files served as they are (`public/`) are each named by `index.html`, the manifest, the Worker's configuration or a rule of the browser, and the generated ones match the script that makes them.

## One way in

From [Client data and sync](../../docs/ARCHITECTURE.md#client-data-and-sync), [Server](../../docs/ARCHITECTURE.md#server) and [Conventions](../../docs/CODE.md#conventions).

- **A19**: Nothing goes around the entry points in a way that lint doesn't see: `fetch` or `indexedDB` through `window`, `self` or `globalThis`, `navigator.sendBeacon`, `EventSource`, `WebSocket`, a URL under `/api/` in an attribute or the CSS, `location.href =`, `history.go()`, and the same in the Service Worker.
- **A20**: From `shared/db.ts`, `shared/api.ts` and `shared/send.ts`, a `.svelte` file imports types and constants at most.
- **A21**: List the exported functions of `shared/db.ts` that write, and what each queues. What the person did is queued in the same transaction; the ones that store what was received say so and queue nothing.
- **A22**: List every use of `navigator.onLine` and of the `online` state: each only shows something, decides when to send, or ends signing out.
- **A23**: List every access to `localStorage`, and hold it against the rule there. One that can't throw at its place needs no `catch`.
- **A24**: The Worker reaches D1 only through Drizzle on `c.var.db`, or on the one that `scheduled` makes, and R2 only through the binding it is handed. Look for `env.DB` elsewhere, `.prepare(`, a binding imported from `cloudflare:workers`, and a call to Cloudflare's own API.
- **A25**: Every answer of the Worker that isn't a success comes from the shared places: the 400 from `invalidRequest`, the 401 from one body, the 404 and 500 from `worker/index.ts`. Go through every route and middleware, the ones from packages included, and find an answer of another shape.
- **A26**: Where `docs/` names one helper for a job (`observeNear`, `isImeKey`, `hasFinePointer`, `IconButton`, `Icon`, `LiveRegion`, `LOCALE`), nothing does that job without it.

## Written twice

From Duplication in [Code](../../docs/REVIEWING.md#code), across files only. [`literals.ts`](../skills/audit-architecture/scripts/literals.ts) finds the texts and numbers; reading finds the rest.

- **A27**: No two files hold the same block of code where a change to one has to be made in the other too: show such a change. Look at each pair that [`repeats.ts --across`](../skills/audit/scripts/code/repeats.ts) prints, and at what is too small for it. The end of `main` in a script is the form that [Scripts](../../docs/CODE.md#scripts) asks for.
- **A28**: Read the parts that do the same for two things side by side: memos and categories (the stores, `worker/app/`, the outbox), the card in the list and the one in the trash, the composer and a card, the app's API and `/api/v1`. Where they differ, the difference is meant; a rule that one has and the other lacks, with no reason given, has drifted.
- **A29**: Each text and number that the script lists has one meaning in one place, or means something else in each. A name that two sides have to agree on (a header, a path, a tag, a key) comes from one constant.
- **A30**: Where a value has to be written twice because one side can't import it (CSS, HTML, YAML, JSON, SQL, a shell command), a comment on each side names the other, or a test compares them. Look for the width where the layout changes, the brand and theme colors, the local D1's ID, the paths under `/api/`, sizes and durations that both CSS and code know, and versions.
- **A31**: Each limit that both the app and the Worker enforce (lengths, numbers, bytes, media types, days) is one constant in `shared/`, and no text shows it as a digit of its own.
- **A32**: Each body that the app and the Worker exchange has one type in `shared/api.ts`, and both sides are checked against it: what the app sends, what the Worker's schema accepts, what the Worker returns and what the app reads. Go route by route; one side without the type can change alone.

## A change, tried out

These ask whether a change that is likely to come tells its author every place it needs. Make it as [Trying a change](../skills/audit-architecture/SKILL.md#trying-a-change) describes, and list the places that stayed silent.

- **A33**: A new field on a memo: add it to `Memo` in `shared/memo.ts`, then follow it from the composer to the device, the outbox, the Worker, D1 and another device. No place drops it without an error. Follow a memo from before the update as well: a row that the device holds, a change that waits in the outbox, a row in D1. Each gets the field, or whoever reads it can do without.
- **A34**: A field taken away from the app's API, or renamed in `shared/api.ts`: the type check stops on both sides. Three are enough: one in what the app sends, one in what the Worker answers, one that a list such as `MEMO_FIELDS` names.
- **A35**: A new screen beside 「ゴミ箱」: add a kind to `Route`. The path, the name, the title, the menu, what is announced and what the screen shows each ask for it.
- **A36**: A new route in `worker/app/`: without its author doing anything, it refuses an old version and a device that isn't signed in, and its failures are logged and answered like the others'.
- **A37**: A new operation in `/api/v1`: without the token it answers 401, it can't be left out of `openapi.yml`, and the tests notice when the file isn't generated again.
- **A38**: A new setting in `app.config.ts`: it reaches the build, the deploy and the tests from one place, and an `app.config.local.ts` that doesn't know it still works.
- **A39**: A new column in `worker/schema.ts` without its migration is noticed before a deploy.
- **A40**: A third kind of synced data beside memos and categories: read what would have to be added, and list each place that names the two one by one. It is wrong where such a place would go on without an error and leave the third out.

## Settings and configuration

From [Settings](../../docs/ARCHITECTURE.md#settings) and, for A45 to A47, Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A41**: Each setting in `app.config.ts` is used, and is one that belongs there.
- **A42**: What a self-hoster set is used everywhere. Search the code, the scripts and the build for `Meep` and `meep`: each is a setting's default, a name that [the hard rules](../../AGENTS.md#hard-rules) or ARCHITECTURE.md keep, or the project's own name. With a `resourceName` of another value, no command and no script still reaches for `meep`.
- **A43**: Each binding and secret has the same name in `cloudflare.config.ts`, the code, `.dev.vars.example` and `vitest.config.ts`; none is missing or unused.
- **A44**: A value that two configuration files need comes from one of them, or A30 holds: ports, folders of the output, the mode names, the define names that `vite.config.ts` and `vitest.config.ts` both set.
- **A45**: The Worker's `Env` is generated from `cloudflare.config.ts` and written by hand nowhere, apart from the bindings that only the tests have.
- **A46**: No change of the runtime since `compatibilityDate` touches what the Worker does: read the [flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) with a later default date. The tests, the dev server and the deployed Worker run with the same date and flags.
- **A47**: What differs between development, preview, test and production is only what must, and a comment at each place says why. List every use of `mode`, of `import.meta.env` and of `process.env`.
- **A48**: Every `.ts` and `.svelte` file is in exactly one `tsconfig.json` that `npm run check` runs, with the types of its own runtime only: no DOM in `shared/`, `sw/` or `worker/`, no Node.js in `src/`, `shared/` or `sw/`. The strictness options are the same in all of them. What `src/`, `sw/` and `shared/` ship is also in one of the two `tsconfig.shipped.json`.
- **A49**: The language level and the browsers that the build aims at (`target`, `lib`, Vite's and Tailwind's defaults) are not above the versions that [Requirements](../../docs/INSTALL.md#requirements) promises, for the app and for the Service Worker.
- **A50**: One version of each tool is named: Node.js in `mise.toml` fits `@types/node`, the workflows and what the scripts use. The packages that [have to go together](../../docs/DEPENDENCIES.md#updating) do. The tools in `mise.toml`, and mise itself in the workflows, are at the newest version that has been out as long as the [cooldown](../../docs/DEPENDENCIES.md#adding-a-package): Dependabot raises neither.
- **A51**: Which paths belong to the Worker is said the same way by all who decide it: `runWorkerFirst`, the routes in `worker/index.ts`, the Service Worker's `denylist`, `public/_headers`, and the app's own screens in `routes.ts`. Take each path that the Worker, a file or a screen answers, and go through all five.

## The Worker

From the same best practices.

- **A52**: Nothing that belongs to one request is kept in a variable outside its handler, in `worker/` or in what it imports: list every `let`, `Map`, `Set` and array at the top of a file.
- **A53**: Every promise in the Worker is awaited, returned or handed to `waitUntil`. Read each call that returns one, also in the middleware and in `scheduled`.

## What was promised

From the [hard rules](../../AGENTS.md#hard-rules) and [Updating](../../docs/INSTALL.md#updating). [`since-releases.ts`](../skills/audit-architecture/scripts/since-releases.ts) compares each released version with the last commit. "Since a release" means since each of them, not only the last. On every change, CI already refuses a released migration that is rewritten or removed, and tests hold the stored rows, `DB_VERSION` and most [names on devices](../../AGENTS.md#hard-rules).

- **A54**: `/api/v1`: no operation, parameter, status, field, type or `required` entry is gone since a release, narrower for what is sent, or wider for what comes back.
- **A55**: What was added is safe for a tool written before: no new parameter is required, a list that comes back gains no value in a field that had a closed set, and no answer that was a success is now an error.
- **A56**: What `openapi.yml` can't say is unchanged too: the order, the units, what counts as in the trash or uncategorized, when a time changes, what a repeated request does. Read `git diff <tag> HEAD -- worker/v1 worker/validate.ts worker/index.ts worker/secret.ts shared/memo.ts shared/image.ts`, and for each change in it ask what a tool would see.
- **A57**: What `/api/v1` shares with the app's API can't change its promise unnoticed. List every import of `worker/v1/` that decides what it accepts or returns. For each, change it as the app might need and see whether the generated `openapi.yml` or a test of `worker/v1/` stops it. One of each kind that you find is enough: a limit, a type, a field that comes back, an answer to an error.
- **A58**: `openapi.yml` names every answer that `/api/v1` can give, also those from the middleware and from `worker/index.ts`: for each path and method, the malformed, the unauthorized, the missing and the failing request.
- **A59**: Nothing outside the app is told to use `/api/app`, and the app itself doesn't use `/api/v1`: read the README, INSTALL.md and what the app requests.
- **A60**: The migrations added since a release only add, also to the tables and columns that come after `FILLED_AFTER` in `worker/migrations.integration.test.ts`. Whether the running version can still write is K26 of `audit-operations`. Those that Drizzle generated are as it wrote them.
- **A61**: A lock or a channel has a new name exactly when its meaning or message format is new: compare what goes through each channel at the tag and now. Any other name on a device that those tests don't write out is unchanged.
- **A62**: If `DB_VERSION` was raised since a release, say why the code couldn't read the old shape next to the new one.
- **A63**: Other names that something already stored or installed relies on are the same since a release: the manifest's `id`, the address of the Service Worker, where images lie in R2, the counter's name in D1, the database and bucket names made from `resourceName`. Compare `vite.config.ts`, `cloudflare.config.ts`, `worker/image-keys.ts`, `worker/seq.ts` and `migrations/` at the tag and now.
