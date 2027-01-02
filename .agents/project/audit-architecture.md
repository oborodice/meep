# Architecture: Meep

What holds here beyond the [audit-architecture](../skills/audit-architecture/SKILL.md) skill, by its headings. Meep's own criteria are in [criteria/architecture.md](criteria/architecture.md), and what was left out is in [left-out.md](audit-architecture/left-out.md). What the project decided is in [ARCHITECTURE.md](../../docs/ARCHITECTURE.md) and the [hard rules](../../AGENTS.md#hard-rules).

## When something is a finding

- What the app keeps are memos, the public API is `/api/v1`, and its description is `openapi.yml`.
- The browsers that the project promises are those in [Requirements](../../docs/INSTALL.md#requirements).
- For A66, the rule and the lines are enough.

## What belongs to others

A mistake that needs a lost request, a second device or an old version belongs to `audit-sync`. The plan is Cloudflare's free one.

## The scripts

What the runtimes share is in `shared/`, and Oxlint's configuration is `.oxlintrc.json`.

## Under each heading

- **Which part depends on which**: for A3, follow each arrow from what belongs to no feature to a feature's folder to its end. The pairs of A6 are in `src/lib/`. For A8, search the tests of `worker/` for Node.js.
- **Where code sits**: for A66, `git ls-files '*.svelte' '*.ts'` lists the names, and `git grep -nE '"(\.\./)+shared/' -- '*.ts' '*.svelte'` prints imports by another path.
- **One way in: the network, the storage, the shared helpers**: list the functions that write and what each queues (A21), and every place that learns that the device is offline (A22).
- **Written twice**: a list of fields, for A32, is such as `MEMO_FIELDS`.
- **Settings and configuration**: those who decide a path (A51) are five.
- **What was promised**:
  - For A56, the code is in `worker/v1 worker/validate.ts worker/index.ts worker/secret.ts shared/memo.ts shared/image.ts`.
  - For A57, the public API's code is `worker/v1/`.
  - For A63, compare `vite.config.ts`, `cloudflare.config.ts`, `worker/image-keys.ts`, `worker/seq.ts` and `migrations/`.

## Trying a change

- The type check is `npm run check`, the lint `npx oxlint`, and the tests run with `npx vitest run <file>…`. `npx tsc -p worker/tsconfig.json` by itself needs the types that `npm run check` generates first (`npm run cf-typegen`).
- When one string stands for the change, such as a constant's value, `node scripts/break-check.ts` makes it, runs the tests and puts it back, as [Checking that a test catches a break](../../docs/TESTING.md#checking-that-a-test-catches-a-break) describes.
- The temporary test of what the Worker answers is `worker/audit-architecture.integration.test.ts`: `npx vitest run --project worker --reporter=default worker/audit-architecture.integration.test.ts`.
- For A33, [An old version](../skills/audit-sync/trying-out.md#an-old-version) runs the app of an earlier release, and `putMemos` in [`contents.ts`](audit/running-the-app.md#drive-it-with-a-script) writes a row into a device's database.
