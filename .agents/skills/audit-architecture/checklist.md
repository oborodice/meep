# Architecture checklist

The items are Meep's own. Each group names the document or reference it comes from. "The script" is the one named above the group; it prints what is there, and the item says what is right.

## Which part depends on which

From [Where code goes](../../../docs/ARCHITECTURE.md#where-code-goes). [`dependencies.ts`](scripts/dependencies.ts) prints the imports. On every change, `.oxlintrc.json` already refuses the imports that ARCHITECTURE.md rules out, `fetch` and `indexedDB` under their bare names, and `reload` on any object; don't look for those again. It doesn't see `fetch` and `indexedDB` through an object, such as `window.fetch`: those are in A19.

- **A1**: The rules in `.oxlintrc.json` still cover everything that ARCHITECTURE.md says about imports and entry points. Take each folder, package and scheduled job that exists now, and find the entry that covers it. Put wrong imports into a file it should cover, one at a time, run `npx oxlint <file>`, and take each out. One spelling per entry isn't enough: try the path with and without its ending (`.ts`, `.js`), a file at the root such as `app.config.ts`, and a new file that no entry names, both as the one that imports and as the one imported. A later entry replaces an earlier one that sets the same rule for the same file: look for a file that loses a rule this way, and for an exception that is no longer needed or lets through more than it is there for. Take out the exceptions one at a time and run `npx oxlint`: an exception is needed when something is then reported, and should let through only that.
- **A2**: Each arrow between top-level folders is one that ARCHITECTURE.md describes: the runtimes import from `shared/`, `.agents/` from `scripts/`. For any other arrow, a comment at the import, or at what is imported, says why; and what is imported loads and passes its type check in both environments.
- **A3**: Of the files directly in `worker/`, only `worker/index.ts` imports from `worker/app/`, `worker/v1/` or a scheduled job.
- **A4**: Where files import each other in a circle, no value is read before it is set, whichever of the files is loaded first. Go through each circle that the script prints.
- **A5**: What belongs to no feature (`src/lib/ui/`, `src/lib/focus/`, the files directly in `src/lib/`) imports no store and nothing that shows or knows memos, categories or the sign-in, directly or through another file. Follow each arrow from there to a feature's folder to its end.
- **A6**: Two feature folders that import each other do so for different jobs. For each such pair in `src/lib/`, name what goes each way; it is wrong when the same data or decision goes back and forth, so that neither side can be understood or changed alone.
- **A7**: Loading a file starts nothing that its importers don't expect. List what each file in `src/`, `shared/` and `worker/` does when it is merely imported (opens the storage, reads `localStorage`, adds a listener, takes a lock, starts a timer), and follow who imports it: no import only for a type, a constant or a small function sets it off in a runtime or at a moment where it fails or does something twice.
- **A8**: Each runtime uses only packages that run there and are meant for it: no Node.js module in `worker/`, no server package in what the browser loads, also through `shared/`. Build and test tools appear in none of them.
- **A9**: Every package in `package.json` is used: by an import, a command in `package.json`, `lefthook.yml` or a workflow, a configuration file or the CSS. Every package that is imported is listed there.
- **A10**: No code outside the tests imports from a `test/` folder, and no test helper stands outside one.
- **A64**: Each file and export that "Files that no code imports" and "Exports that no other code imports" print is needed. A file is named by `index.html`, a configuration or a command, and a function of an audit skill by that skill's documents. An export that only tests use is a value that they [may not copy](../../../docs/TESTING.md#any-test), or a function of a [script](../../../docs/CODE.md#scripts) that decides something. What only its own file uses isn't exported, and what nothing uses goes.

## Where code sits

From the same section, and [Code](../../../docs/REVIEWING.md#code) in REVIEWING.md: file boundaries and folders. The script is `dependencies.ts` again.

- **A11**: Everything in `shared/` is needed by a second runtime. Follow a name that only `shared/` itself uses to who uses that. A function or a whole file that only one runtime reaches belongs in that runtime's folder. A constant may stay beside its fellows, such as one limit among several, and so may what `shared/db.ts` offers, since it is the only entry to its data.
- **A12**: The reverse: nothing that two runtimes need is written in each of them, or imported from one runtime's folder by another.
- **A13**: A file sits with the feature or concern that it is about. Go through "Files that only one other folder imports": it is in the wrong place when it holds nothing of its own folder's concern, so that whoever changes the importing feature wouldn't look there.
- **A65**: No function works mostly on another file's data. Look for one that reads several fields of what another file holds, or changes it step by step, and uses little of its own file: it belongs beside that data. One that brings together the data of several files, or only shows it, is right where it is.
- **A14**: A folder holds files of one concern. No subfolder holds a single file, and one that has grown separate groups has a subfolder for each. For a folder with more than ten files besides tests, name the groups.
- **A15**: A decision that several features ask for is made in one file. List the questions that code outside one feature asks (is this memo empty, in this category, too long, unsent; is the device signed in, outdated, offline; is this the frontmost layer), and find where each is answered: one function for each, that all of them call.
- **A16**: A skill's `scripts/` holds only what relies on that skill. What two skills import is in `audit/scripts/` or `scripts/`, and what anyone working on the project could use is in `scripts/`.
- **A17**: Test helpers sit in the `test/` folder of the code they serve, and `shared/test/` holds what the tests of more than one of `shared/`, `src/` and `worker/` need. No two of these folders hold a helper for the same job.
- **A18**: Files served as they are (`public/`) are each named by `index.html`, the manifest, the Worker's configuration or a rule of the browser, and the generated ones match the script that makes them.

## One way in

From [Client data and sync](../../../docs/ARCHITECTURE.md#client-data-and-sync), [Server](../../../docs/ARCHITECTURE.md#server) and [Conventions](../../../docs/CODE.md#conventions).

- **A19**: Nothing goes around the entry points in a way that lint doesn't see: `fetch` or `indexedDB` through `window`, `self` or `globalThis`, `navigator.sendBeacon`, `EventSource`, `WebSocket`, a URL under `/api/` in an attribute or the CSS, `location.href =`, `history.go()`, and the same in the Service Worker.
- **A20**: Components read and write data only through the stores. From `shared/db.ts`, `shared/api.ts` and `shared/send.ts`, a `.svelte` file imports types and constants at most.
- **A21**: Every function of `shared/db.ts` that writes what the person did also puts it in the outbox, in the same transaction. List the exported functions that write and what each queues; the ones that store what was received say so and queue nothing.
- **A22**: Nothing the person can do branches on being online. List every use of `navigator.onLine` and of the `online` state: each only shows something or decides when to send.
- **A23**: Every access to `localStorage` stands where a throw is caught or can't happen, and holds a small string under a key that begins with `meep:`.
- **A24**: The Worker reaches D1 only through Drizzle on `c.var.db`, or on the one that `scheduled` makes, and R2 only through the binding it is handed. Look for `env.DB` elsewhere, `.prepare(`, a binding imported from `cloudflare:workers`, and a call to Cloudflare's own API.
- **A25**: Every answer of the Worker that isn't a success comes from the shared places: the 400 from `invalidRequest`, the 401 from one body, the 404 and 500 from `worker/index.ts`. Go through every route and middleware, the ones from packages included, and find an answer of another shape.
- **A26**: Where `docs/` names one helper for a job (`observeNear`, `isImeKey`, `hasFinePointer`, `IconButton`, `Icon`, `LiveRegion`, `LOCALE`), nothing does that job without it.

## Written twice

From Duplication in [Code](../../../docs/REVIEWING.md#code), across files only. [`literals.ts`](scripts/literals.ts) finds the texts and numbers; reading finds the rest.

- **A27**: No two files hold the same block of code where a change to one has to be made in the other too: show such a change. Look at each pair that [`repeats.ts --across`](../audit/scripts/repeats.ts) prints, and at what is too small for it. The end of `main` in a script is the form that [Scripts](../../../docs/CODE.md#scripts) asks for.
- **A28**: Read the parts that do the same for two things side by side: memos and categories (the stores, `worker/app/`, the outbox), the card in the list and the one in the trash, the composer and a card, the app's API and `/api/v1`. Where they differ, the difference is meant; a rule that one has and the other lacks, with no reason given, has drifted.
- **A29**: Each text and number that the script lists has one meaning in one place, or means something else in each. A name that two sides have to agree on (a header, a path, a tag, a key) comes from one constant.
- **A30**: Where a value has to be written twice because one side can't import it (CSS, HTML, YAML, JSON, SQL, a shell command), a comment on each side names the other, or a test compares them. Look for the width where the layout changes, the brand and theme colors, the local D1's ID, the paths under `/api/`, sizes and durations that both CSS and code know, and versions.
- **A31**: Each limit that both the app and the Worker enforce (lengths, numbers, bytes, media types, days) is one constant in `shared/`, and no text shows it as a digit of its own.
- **A32**: Each body that the app and the Worker exchange has one type in `shared/api.ts`, and both sides are checked against it: what the app sends, what the Worker's schema accepts, what the Worker returns and what the app reads. Go route by route; one side without the type can change alone.

## A change, tried out

These ask whether a change that is likely to come tells its author every place it needs. Make it as [Trying a change](SKILL.md#trying-a-change) describes, and list the places that stayed silent.

- **A33**: A new field on a memo: add it to `Memo` in `shared/memo.ts`, then follow it from the composer to the device, the outbox, the Worker, D1 and another device. No place drops it without an error. Follow a memo from before the update as well: a row that the device holds, a change that waits in the outbox, a row in D1. Each gets the field, or whoever reads it can do without.
- **A34**: A field taken away from the app's API, or renamed in `shared/api.ts`: the type check stops on both sides. Three are enough: one in what the app sends, one in what the Worker answers, one that a list such as `MEMO_FIELDS` names.
- **A35**: A new screen beside 「ゴミ箱」: add a kind to `Route`. The path, the name, the title, the menu, what is announced and what the screen shows each ask for it.
- **A36**: A new route in `worker/app/`: without its author doing anything, it refuses an old version and a device that isn't signed in, and its failures are logged and answered like the others'.
- **A37**: A new operation in `/api/v1`: without the token it answers 401, it can't be left out of `openapi.yml`, and the tests notice when the file isn't generated again.
- **A38**: A new setting in `app.config.ts`: it reaches the build, the deploy and the tests from one place, and an `app.config.local.ts` that doesn't know it still works.
- **A39**: A new column in `worker/schema.ts` without its migration is noticed before a deploy.
- **A40**: A third kind of synced data beside memos and categories: read what would have to be added, and list each place that names the two one by one. It is wrong where such a place would go on without an error and leave the third out.

## Settings and configuration

From [Settings](../../../docs/ARCHITECTURE.md#settings) and, for A45 to A47, Cloudflare's [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/).

- **A41**: `app.config.ts` holds only what self-hosters may change, each setting is used, and none of them decides how the app behaves.
- **A42**: What a self-hoster set is used everywhere. Search the code, the scripts and the build for `Meep` and `meep`: each is a setting's default, a name that [the hard rules](../../../AGENTS.md#hard-rules) or ARCHITECTURE.md keep, or the project's own name. With a `resourceName` of another value, no command and no script still reaches for `meep`.
- **A43**: Each binding and secret has the same name in `cloudflare.config.ts`, the code, `.dev.vars.example` and `vitest.config.ts`; none is missing or unused.
- **A44**: A value that two configuration files need comes from one of them, or A30 holds: ports, folders of the output, the mode names, the define names that `vite.config.ts` and `vitest.config.ts` both set.
- **A45**: The Worker's `Env` is generated from `cloudflare.config.ts` and written by hand nowhere, the tests' extra bindings included.
- **A46**: No change of the runtime since `compatibilityDate` touches what the Worker does: read the [flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) with a later default date. The tests, the dev server and the deployed Worker run with the same date and flags.
- **A47**: What differs between development, preview, test and production is only what must, and a comment at each place says why. List every use of `mode`, of `import.meta.env` and of `process.env`.
- **A48**: Every `.ts` and `.svelte` file is in exactly one `tsconfig.json` that `npm run check` runs, with the types of its own runtime only: no DOM in `shared/`, `sw/` or `worker/`, no Node.js in `src/`, `shared/`, `sw/` or `worker/`. The strictness options are the same in all of them.
- **A49**: The language level and the browsers that the build aims at (`target`, `lib`, Vite's and Tailwind's defaults) are not above the versions that [Requirements](../../../docs/INSTALL.md#requirements) promises, for the app and for the Service Worker.
- **A50**: One version of each tool is named: Node.js in `mise.toml` fits `@types/node`, the workflows and what the scripts use. The packages that [have to go together](../../../docs/DEPENDENCIES.md#updating) do.
- **A51**: Which paths belong to the Worker is said the same way by all who decide it: `runWorkerFirst`, the routes in `worker/index.ts`, the Service Worker's `denylist`, `public/_headers`, and the app's own screens in `routes.ts`. Take each path that the Worker, a file or a screen answers, and go through all five.

## The Worker

From the same best practices.

- **A52**: Nothing that belongs to one request is kept in a variable outside its handler, in `worker/` or in what it imports: list every `let`, `Map`, `Set` and array at the top of a file.
- **A53**: Every promise in the Worker is awaited, returned or handed to `waitUntil`. Read each call that returns one, also in the middleware and in `scheduled`.

## What was promised

From the [hard rules](../../../AGENTS.md#hard-rules) and [Updating](../../../docs/INSTALL.md#updating). [`since-releases.ts`](scripts/since-releases.ts) compares each released version with the last commit. "Since a release" means since each of them, not only the last.

- **A54**: `/api/v1`: nothing is removed or changed since a release. No operation, parameter, status, field, type or `required` entry is gone, narrower for what is sent, or wider for what comes back.
- **A55**: What was added is safe for a tool written before: no new parameter is required, a list that comes back gains no value in a field that had a closed set, and no answer that was a success is now an error.
- **A56**: What `openapi.yml` can't say is unchanged too: the order, the units, what counts as in the trash or uncategorized, when a time changes, what a repeated request does. Read `git diff <tag> HEAD -- worker/v1 worker/validate.ts worker/index.ts worker/secret.ts shared/memo.ts shared/image.ts`, and for each change in it ask what a tool would see.
- **A57**: What `/api/v1` shares with the app's API can't change its promise unnoticed. List every import of `worker/v1/` that decides what it accepts or returns. For each, change it as the app might need and see whether the generated `openapi.yml` or a test of `worker/v1/` stops it. One of each kind that you find is enough: a limit, a type, a field that comes back, an answer to an error.
- **A58**: `openapi.yml` names every answer that `/api/v1` can give, also those from the middleware and from `worker/index.ts`: for each path and method, the malformed, the unauthorized, the missing and the failing request.
- **A59**: Nothing outside the app is told to use `/api/app`, and the app itself doesn't use `/api/v1`: read the README, INSTALL.md and what the app requests.
- **A60**: The released migrations are neither rewritten nor removed. The ones added since only add: no statement drops, renames or empties something, or refuses what [the running version](../../../docs/INSTALL.md#updating) still writes, such as a new `NOT NULL` column without a default.
- **A61**: No name that a device holds has changed: the cookie, the database, the keys of `localStorage`. A new name for a lock or a channel goes with a new meaning or message format, and the reverse: compare what goes through each channel at the tag and now.
- **A62**: `DB_VERSION` is the same as in the last release. If it was raised, say why the code couldn't read the old shape next to the new one.
- **A63**: Other names that something already stored or installed relies on are the same since a release: the manifest's `id`, the address of the Service Worker, where images lie in R2, the counter's name in D1, the database and bucket names made from `resourceName`. Compare `vite.config.ts`, `cloudflare.config.ts`, `worker/image-keys.ts`, `worker/seq.ts` and `migrations/` at the tag and now.
