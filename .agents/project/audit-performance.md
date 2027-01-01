# Performance: Meep

What holds here beyond the [audit-performance](../skills/audit-performance/SKILL.md) skill, by its headings. An entry is a memo.

- The project's own criteria are in [criteria/performance.md](criteria/performance.md), and [left-out.md](audit-performance/left-out.md) says what they leave out.
- The examples for measuring what the scripts don't are in [trying-out.md](audit-performance/trying-out.md).

## The large data

It is the large Meep, which the project's criteria describe at their top. [`large-data.ts`](../skills/audit-performance/scripts/large-data.ts) makes its memos, the same ones each time, and 200 of them for the comparison. The images are only names there: the two scripts for the server put small files in R2 for them, and in the browser each is answered with a drawn one.

### What the numbers mean

- `start.ts` and `use.ts` slow the CPU, and print by how much. The other scripts slow nothing. To set the factor, such as for comparing a proposal, pass `--slowdown <times>`.
- The times that the scripts print are the median and, in brackets, the shortest and the longest run.

## What belongs to others

A loop or a retry that a failed request, a second tab or a second device starts belongs to `audit-sync`.

## The scripts

Run these from the worktree's root, one at a time. They print what they measured and don't judge it. Those that take a port need a free one of your own, build the app, and delete the checkout's local data ([Bounds](../skills/audit/common.md#bounds)). The minutes are those of a slow computer with two cores.

- **Opening** (up to 5 minutes): `node <skills>/audit-performance/scripts/page/start.ts <port>`. `run` is the share of a file that ran.
- **The first sync** (3 minutes): `node <skills>/audit-performance/scripts/page/first-sync.ts <port>`.
- **Using** (up to 5 minutes each): `node <skills>/audit-performance/scripts/page/use.ts <port> edit` and the same with `screens`. Opening a screen the first time, measured once, and again are separate lines.
- **Staying open** (2 minutes): `node <skills>/audit-performance/scripts/page/idle.ts <port>`. It prints five rounds, in MB and nodes.
- **The Worker's CPU time** (3 minutes): `node <skills>/audit-performance/scripts/server/server-cpu.ts <port>`.
- **Queries and rows**: `node <skills>/audit-performance/scripts/server/server-usage.ts`, for the same requests.
- **What the files hold**: `node <skills>/audit-performance/scripts/parts.ts`. `(other)` is what no source map leads back to. It leaves a build without the name `a` behind: [build again](audit/running-the-app.md#build-it) before you use the app.

To measure a request that isn't in the list, add it to [`requests.ts`](../skills/audit-performance/scripts/server/requests.ts) in the worktree, and undo that at the end: both scripts for the server send it.

### Under each heading

- **Part 1**: read `index.html`, `src/main.ts`, `src/App.svelte`, `sw/sw.ts` and `vite.config.ts`. For P10, read `public/_headers`.
- **Part 2**: read `src/lib/memos/memos.svelte.ts`, `src/lib/by-id.ts`, `src/lib/memos/list/IncrementalList.svelte` and the card's components. For P28, take `receive a change`. For P32, try 1,000 and 10,000.
- **Part 3**: read `src/lib/images/`, `src/lib/memos/card/CardThumbnails.svelte` and `worker/app/images.ts`.
- **Part 4**: read the timers in `src/` and `shared/`, and `src/lib/sync/sync.ts`.
- **Part 5**: read `shared/db/`, `shared/send.ts` and `shared/api.ts`. `server-usage.ts` prints the size of each answer.
- **Part 6**: read `worker/schema.ts`, `worker/synced.ts` and every query in `worker/`.
- **Part 7**: `node scripts/bundle-size.ts` prints the sizes of the files alone, and for P98 `node scripts/bundle-size.ts <tag>` those of a release.

## When something is missing

The [setup](../../docs/CONTRIBUTING.md#development) says how to install Chromium.
