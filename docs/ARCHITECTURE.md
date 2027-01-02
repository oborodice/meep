# Architecture

Meep is a single-page app with a Service Worker, served by a Cloudflare Worker that keeps memos in D1 and images in R2. The app works on the device's own copy of the data, in IndexedDB, and sends every change to a memo or category to the Worker through an outbox.

Some rules here break devices or production data when missed; they are in [AGENTS.md](../AGENTS.md#hard-rules), and they apply to every change.

## Where code goes

Each folder holds the code of one runtime or one job:

- `src/`: the app, the page that the user sees: its Svelte components, and the code that runs only in the page (the stores, sync, focus, images).
  - A file sits with the files of its feature or concern (`src/lib/memos/card/`, `src/lib/images/viewer/`, `src/lib/focus/`); shared UI parts go in `src/lib/ui/`, and small helpers that belong to no one feature stay directly in `src/lib/`. These, and `src/lib/focus/`, import no store and nothing that shows or knows memos, categories or the sign-in, directly or through another file, unless a comment there says why (lint doesn't check this).
- `sw/`: the Service Worker: it caches the app so that it opens offline, and sends what a closed page left: the outbox and the text kept right before closing. The page asks for both when it closes; in browsers that have it, Background Sync sends the outbox once the device is online.
- `worker/`: the server, with the app's API (`/api/app`) in `worker/app/`, the API for other tools (`/api/v1`) in `worker/v1/`, and the scheduled jobs (`trash.ts` and `image-cleanup.ts`). The other files directly in `worker/` are the entry (`index.ts`), which starts all of these, and the base they share, such as the schema, `seq` and validation; `worker/app/`, `worker/v1/` and the scheduled jobs never import from each other.
- `shared/`: code that more than one runtime runs. Its type check uses the Service Worker's settings, so it can't use `document`. Lint keeps Svelte out of it and out of `sw/`.
- `vite/`: Node.js code that `vite.config.ts`, `cloudflare.config.ts` and `scripts/deploy.ts` run at build and deploy time, and `vitest.config.ts` before the tests.
- `scripts/`: the commands anyone working on the project uses. It never imports from `.agents/`.
- `tests/`: the tests of the root's files and of the repository as a whole, since none goes in the root, among the configuration that people look for there. One that needs another folder's runtime or type check goes in that folder, and every other test sits next to what it tests.
- `.agents/`: what only coding agents read, such as their skills. The scripts of the skills and `scripts/` are complete without each other, so the small parts that both need are in both; only those of `audit-sync`, which stays in this project, import from the rest of it. The scripts in `.agents/project/` are Meep's own, and may import from any part of it, but nothing of the skills. Where its files go is in [Where rules go](../.agents/skills/working-rules/where-rules-go.md#where-the-files-of-the-skills-go).
- `migrations/`: the D1 migrations, generated from `worker/schema.ts` (see [Server](#server)).
- `public/`: files served as they are, such as the icons and `_headers`.

New code goes in `shared/` only when a second runtime needs it: the Service Worker or the Worker as well as the app. A constant may stay beside its fellows, though, and so may all that the only entry to some data or to the network offers. Keep Zod, Hono and Drizzle out of client code. Validation stays separate on each side; only limits and small checks are shared through `shared/` (e.g. `MAX_BODY_LENGTH`, `isValidCategoryName`).

`npm run lint` checks the other imports that these rules name, and the single entry points for the network, IndexedDB and reloading under [Client data and sync](#client-data-and-sync). It also refuses files that import each other in a circle: depending on which loads first, one may read a value of the other before it is set. A circle through `import type` is allowed. It doesn't see one through a dynamic `import()`, nor one through `import { type … }`, which still loads the file: write `import type` instead. When one of these rules changes, change `.oxlintrc.json` with it.

Test helpers sit in the `test/` folder of the code they serve: `src/test/` for the app's tests, `worker/test/` for the server's, `scripts/test/` for the scripts', and `shared/test/` for what tests in both `shared/` and another folder use.

What coding agents follow goes where any agent can read it: AGENTS.md, `docs/` and `.agents/`.

## Settings

`app.config.ts` holds only what self-hosters may change (names, resources). App behavior, such as the trash's 30 days, stays in the code that uses it, and so do the `openapi.yml` title 「Meep API」 and the hidden sign-in username `meep` (changing it stops saved passphrases from filling in).

## Platform

- Design within Cloudflare's free plan ([Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/limits/), [R2](https://developers.cloudflare.com/r2/pricing/)), e.g. the few milliseconds of CPU time that a request or a daily job gets.

## Server

- Write D1 queries with Drizzle.
- Every write to synced data (memos, categories) goes through `withNextSeq` (`worker/seq.ts`), so the `seq` increase and the write share one D1 batch.
- Error responses are `{ "error": "…" }`. The details of a 400 go to `console.warn` through `invalidRequest` (`worker/validate.ts`), not into the response. An unexpected error (a 500) or a failed daily job goes to `console.error` through `logFailure` (`worker/log-failure.ts`). The Worker's own logs never contain submitted values (passphrase, memo bodies), the hash of a device's token, its User-Agent or an IP address. The one exception is the path of a refused request, logged without its query.
- The client drops a queued change only on 400. It keeps it on 401 and 409 until the user signs in or updates, and resends on any other status. Return 400 only for input that can never succeed, and cap inputs so oversized ones get 400, not a 500 that blocks the queue.
- Writes are idempotent: the same request sent again (the outbox and Background Sync may resend) gives the same result, and undoes nothing another device changed in between. Each change to a memo or category carries a `changeToken` that a resend keeps; `upsertChange` (`worker/synced.ts`) writes each token once. The exception is a request that the device gave up and that arrives after a later change of its own: it counts as a new change (`changeTokens` in `worker/schema.ts`).
- When two devices change the same field of a memo, or the same category, the last change to arrive wins. Images are the exception: a change names the images that it attached or removed (`imageIds`), and only those change in the list that the server holds, or that a device holds, so that an image attached on another device stays. Two devices together can so exceed `MAX_IMAGES`; nothing is dropped then, and the app lets no more be attached until there are fewer.
- Change tables in `worker/schema.ts` and generate the migration with `npm run db:generate`; leave the generated SQL as it is. Data-only changes go in `npm run db:generate -- --custom --name <name>`.

## Client data and sync

- The UI reads and writes only local data (IndexedDB) through the stores of memos, categories and half-written memos, and every change to a memo or category goes through the outbox. A half-written memo stays on the device until it is added.
  - No direct server calls from components, and no online/offline branches, with two exceptions. Signing out needs the server. And text kept right before closing is laid over its row at once when the device is offline, however old it is, since the app can't first receive what other devices changed (`takeUpJustTyped`).
- One entry point each: IndexedDB only in `shared/db/`, which all other code uses through `shared/db.ts` (apart from the existence check in `storage-usable.ts`), the network only in `shared/api.ts`, page reloads only through `reloadPage` (`src/lib/reload.ts`).
- Signing out has only two outcomes: signed out, with everything deleted from the device, or not signed out, with nothing changed and the app going on as before. So what is unsent is asked about before the server is told, and the tab can't be used until the end, with a limit on each request and each wait for another tab.
  - When the server's answer is lost, the app goes on, and deletes everything, also what was written since, once a 401 shows that the device was signed out (`src/lib/auth/unfinished-sign-out.ts`).
  - A sign-in that only expires keeps the data. But once a sign-out was begun, a 401 deletes it, even if the sign-in only expired: the two can't be told apart. This ends when a later answer shows that the sign-out didn't happen.
- Memos and images live on the device only in IndexedDB, so that signing out deletes them all: every `/api/` response stays `Cache-Control: private, no-store`, and the Service Worker never caches `/api/`.
- Every attached image is redrawn through a canvas before upload (`resize.ts`), which strips EXIF such as location; small images too.
- Which category a memo is in is decided only by `categoryOf` and `inCategory` (`shared/memo.ts`), in the UI and in `/api/v1`: a memo whose category was deleted counts as uncategorized.
- Old and new versions run side by side in different tabs during an update. When the message format of a `BroadcastChannel` (`meep-memos`, `meep-categories`, `meep-send-result`, `meep-db-deleting`) changes, rename the channel. Keep shared lock names such as `meep-send`.
- What a device stored before an update lacks a field that the update adds to memos or categories: its rows, the changes waiting in the outbox and half-written memos. When the Worker requires that field, it answers their changes with 400, and the device drops them without telling the user: the edit still shows there, but never reaches the server. So fill the field in where the device reads them, or let both the device's code and the Worker do without it.
- Tell other tabs about a change only after the write has succeeded: a tab that finds the row missing removes it from the screen if the device has received everything.
- Whatever changes a memo's body or a category's name on the device, or deletes the memo or category, also removes the text that `keepUnsaved` (`shared/db/unsaved.ts`) kept for it, in the same transaction.
  - Otherwise that text, typed right before the page closed or reloaded, later overwrites the newer one: it is laid over the row by the Service Worker right after the page has gone, at the next start, or once changes have been received from the server. Kept for something deleted, it counts as unsent when signing out.
  - What is kept can also be the decision to delete a memo that was left empty, which is carried out only after changes have been received from the server.
- Keys that stay in `localStorage` start with `meep:` and hold small strings only, never what someone wrote: signing out deletes the database, not these.
- The Service Worker never calls `skipWaiting` on its own; a new version takes over only when the user presses 「更新する」.
