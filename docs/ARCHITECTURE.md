# Architecture

Meep is a single-page app with a Service Worker, served by a Cloudflare Worker that keeps memos in D1 and images in R2. The app works on the device's own copy of the data, in IndexedDB, and sends every change to the Worker through an outbox.

Some rules here break devices or production data when missed; they are in [AGENTS.md](../AGENTS.md#hard-rules), and they apply to every change.

## Where code goes

Each folder holds the code of one runtime or one job:

- `src/`: the app, the page that the user sees: its Svelte components, and the code that runs only in the page (the stores, sync, focus, images). A file sits with the files of its feature or concern (`src/lib/memos/card/`, `src/lib/images/viewer/`, `src/lib/focus/`); shared UI parts go in `src/lib/ui/`, and small helpers that belong to no one feature stay directly in `src/lib/`. A folder gets subfolders when it grows separate groups of files, and no subfolder is made for a single file.
- `sw/`: the Service Worker: it caches the app so that it opens offline, and sends the outbox in the background (Background Sync).
- `worker/`: the server. `worker/index.ts` serves the app's API (`/api/app`) from `worker/app/` and the API for other tools (`/api/v1`) from `worker/v1/`, and runs the scheduled jobs (`trash.ts`, `image-cleanup.ts`). The files directly in `worker/` are the base they share, such as the schema, `seq` and validation; `worker/app/`, `worker/v1/` and the scheduled jobs never import from each other.
- `shared/`: code that more than one runtime runs. Its type check uses the Service Worker's settings, so it can't use `document` or Svelte.
  - The app and the Service Worker: `db.ts` (IndexedDB) and `send.ts` (sending the outbox).
  - The app, the Service Worker and the Worker: `api.ts` (the app's API: paths, request and response types, and the app's calls) and `build.ts` (the build ID).
  - The app and the Worker: `memo.ts`, `category.ts`, `image.ts` and `time.ts`, and `text.ts` and `locale.ts` through them.
  - The app only: `app.ts` (the app's name, filled in at build time like the build ID).
- `vite/`: Node.js code that `vite.config.ts` and `cloudflare.config.ts` run at build and deploy time: reading the settings, making the build ID, building the theme's classic script.
- `scripts/`: the commands anyone working on the project uses, such as `break-check`, `bundle-size` and `deploy`. `.agents/skills/work-issue/scripts/` holds only what relies on the work-issue skill's own steps and worktree lock (`setup-worktree`, `publish`, `squash`, `read-record`). `scripts/` never imports from the skill.
- `migrations/`: the D1 migrations, generated from `worker/schema.ts` (see [Server](#server)).
- `public/`: files served as they are: the icons, and `_headers` with the security headers for the app's files.

New code goes in `shared/` only when a second runtime needs it: the Service Worker or the Worker as well as the app. Code that only the app runs goes in `src/`, and code that only the Worker runs in `worker/`. Keep Zod, Hono and Drizzle out of client code. Validation stays separate on each side; only limits and small checks are shared through `shared/` (e.g. `MAX_BODY_LENGTH`, `isValidCategoryName`).

Test helpers sit in the `test/` folder of the code they serve: `src/test/` for the app's tests, `worker/test/` for the server's, `scripts/test/` for the scripts', and `shared/test/` for the data that `shared/` defines (memos, categories, images, the server's answers), which tests in `shared/`, `src/` and `worker/` use.

## Settings

- `app.config.ts` holds only what self-hosters may change (names, resources). App behavior, such as the trash's 30 days, stays in the code, and so do the `openapi.yml` title 「Meep API」 and the hidden sign-in username `meep` (changing it stops saved passphrases from filling in). Restart the dev server after adding a `define`.
- `cloudflare.config.ts` holds how the Worker runs on Cloudflare: its name (from `app.config.ts`), the compatibility date, which URLs reach the Worker, the daily scheduled job, and its bindings (the secrets, D1 and R2).
- The secrets' values go in `.dev.vars` locally and in `.dev.vars.production` for deploying; their names are in `.dev.vars.example`.
- Limits that the app and the Worker both check live in `shared/`, such as `MAX_BODY_LENGTH` in `shared/memo.ts` and the image limits in `shared/image.ts`.
- Other values that set the app's behavior stay in the code that uses them.

## Platform

- Design within the Cloudflare free plan (Workers, D1, R2), e.g. at most 50 D1 queries per Worker invocation.

## Server

- Write D1 queries with Drizzle. Inside `sql`, values go through `${}` and column and table names come from the schema objects; outside input never reaches `sql.raw`.
- Every write to synced data (memos, categories) goes through `withNextSeq` (`worker/seq.ts`), so the `seq` increase and the write share one D1 batch.
- Error responses are `{ "error": "…" }`. The details of a 400 go to `console.warn` through `invalidRequest` (`worker/validate.ts`), not into the response. Logs never contain submitted values (passphrase, memo bodies).
- The client drops a queued change only on 400. It keeps it on 401 and 409 until the user signs in or updates, and resends on any other status. Return 400 only for input that can never succeed, and cap inputs so oversized ones get 400, not a 500 that blocks the queue.
- Read a `Content-Type` header by its media type only: lower-cased, without parameters, as Hono's validator does for JSON. HTTP media types ignore case and may carry parameters. Values the API defines in a body, such as a memo image's `type`, stay exact.
- Writes are idempotent: the same request sent again (the outbox and Background Sync may resend) gives the same result.
- Clear a cookie with the same attributes it was set with; a different `Path` leaves the old one.
- Change tables in `worker/schema.ts` and generate the migration with `npm run db:generate`; leave the generated SQL as it is. Data-only changes go in `npm run db:generate -- --custom --name <name>`.

### Local D1

- Keep the `counters` row when emptying tables.
- Add test memos with `PATCH`, not hand-written `INSERT`s, whose `seq` collides.
- Delete test devices only with `user_agent LIKE '%HeadlessChrome%'` or `'curl/%'`; a version match also signs out the real browser.

## Client data and sync

- The UI reads and writes only local data (IndexedDB) through the memo and category stores, and every change goes through the outbox. No online/offline branches, no direct server calls from components.
- One entry point each: IndexedDB only in `shared/db.ts` (apart from the existence check in `storage-usable.ts`), the network only in `shared/api.ts`, page reloads only through `reloadPage` (`src/lib/reload.ts`).
- Store image data in IndexedDB as bytes and a type, not as a `Blob` (Safari's private browsing can't store Blobs). Read anything asynchronous before opening the transaction.
- Images live on the device only in IndexedDB: image responses stay `Cache-Control: private, no-store`, and the Service Worker never caches `/api/`.
- Every attached image is redrawn through a canvas before upload (`resize.ts`), which strips EXIF such as location; small images too.
- Which category a memo is in is decided only by `categoryOf` and `inCategory` (`shared/memo.ts`), in the UI and in `/api/v1`: a memo whose category was deleted counts as uncategorized.
- Old and new versions run side by side in different tabs during an update. When the message format of a `BroadcastChannel` (`meep-memos`, `meep-categories`, `meep-db-delete-failed`) changes, rename the channel. Keep shared lock names such as `meep-send`.
- Tell other tabs about a change only after the write has succeeded: a tab that finds the row missing removes it from the screen.
- `localStorage` may throw when the browser blocks storage; catch it. Keys that stay start with `meep:` and hold small strings only.
- The Service Worker never calls `skipWaiting` on its own; a new version takes over only when the user presses 「更新する」.
