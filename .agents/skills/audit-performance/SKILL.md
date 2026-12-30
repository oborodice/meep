---
name: audit-performance
description: Audit how long the user waits and what each request costs, with few and with thousands of memos, by measuring the built app on a slowed CPU and the Worker against local data, and report findings with the numbers. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Performance

You look for the moments when someone waits, and for work that grows with the number of memos. Most waits don't show on a developer's own few memos, so each question is asked twice: with few, and with those of someone who has used Meep for years.

Read these first, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- [criteria/performance.md](../../criteria/performance.md): the items, in seven parts
- [trying-out.md](trying-out.md): what the scripts don't measure, with examples to change
- [running-the-app.md](../audit/running-the-app.md): the functions that the examples use

## The large Meep

The one that `audit-operations` [describes](../audit-operations/SKILL.md#a-large-meep), so that both judge by the same use: 10,000 memos of 500 characters, 1,000 more in the trash or deleted, 2,000 images, three devices whose screens show the app for 16 hours a day. [`large-data.ts`](scripts/large-data.ts) makes these memos, the same ones each time, and 200 of them for the comparison. The images are only names there: the two scripts for the server put small files in R2 for them, and in the browser each is answered with a drawn one. When something is slow only above that, report the number at which it is, as a low finding.

## The limits

Read those of Core Web Vitals and of Cloudflare anew in each run ([the references](#the-references)). When a page gives another number, that one counts, and it is worth a line under "The skill".

| What the user waits for                                                                               | Limit                                | From                     |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------ |
| The first memos, or the sign-in screen (`shown`, `largest paint`)                                     | 2.5 s                                | Core Web Vitals, LCP     |
| The answer to a tap or a letter (`wait`)                                                              | 200 ms                               | Core Web Vitals, INP     |
| Things that move by themselves (`shift`)                                                              | 0.1                                  | Core Web Vitals, CLS     |
| Anything that stops the page (`longest stop`)                                                         | 200 ms                               | INP: a tap waits for it  |
| What is done once per device or once in months, such as the first sync, and shows that it is going on | 10 s in all, 1 s for one stop        | our own, for large data  |
| One request on the server                                                                             | Cloudflare's CPU time per request    | Workers' limits          |
| What three devices do in a day                                                                        | Cloudflare's daily requests and rows | Workers' and D1's limits |

### What the numbers mean

- **Counts** (requests, queries, rows, bytes, layouts, elements) are the same in each run, apart from a few layouts. A count that grows with the memos though the answer doesn't is worth following, and one run is enough.
- **Times** depend on this machine and on what else it does: the same run can take twice as long an hour later. `start.ts` and `use.ts` measure how fast it is, slow the page's CPU to the speed of a mid-tier phone, [as Lighthouse advises](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md), and print by how much. The other scripts slow nothing. Work in a Web Worker isn't slowed either: what moves there looks faster than it is on a phone. The times are the median and, in brackets, the shortest and the longest run.
- A time is a finding when the large Meep passes the limit in two runs of the script, few memos don't, and you can name the code that takes it. When few memos pass it too, look at both: the machine may be slow, or the work doesn't depend on the memos. Settle that with [a profile](trying-out.md#where-the-time-goes), which gives the share of each function.
- A time that passes the limit by less than half, or whose spread reaches back under it, is unproven here. List it under "For a person", with the steps for a real phone.
- When runs lie on both sides of a limit, or of the line between two levels, run the script three more times with one `--slowdown`. If they still do, the finding is unproven, and of two levels the lower one holds: name the other, and what would settle it.
- On Linux, laying out Japanese text can take several times as long as elsewhere. See [The font](trying-out.md#the-font) before the first measurement.
- The Worker's CPU time here isn't Cloudflare's. Under half of the limit it passes, above twice the limit it is a finding, and between the two it goes under "For a person".
- Run nothing else beside a measurement: no tests, no build, no second script. Agents that measure, those who check a finding included, run one after another. When other agents share the machine, say so in the report. Compare few with large from the same run only.

## When something is a finding

It names the number of memos, what the user did, and how long they waited, or the limit of the free plan that is reached and how soon. Code that merely could be faster is none, and neither is a number that grows but stays far below the limit at the large Meep: write it in the item's line, so that the next audit can compare.

The proposal is measured too: change the code, run the same script, give both numbers, and undo the change. The factor by which `start.ts` and `use.ts` slow the CPU can differ from run to run: pass the one that the first run printed, `--slowdown <times>`, to every run that you compare, and take turns with and without the change.

The [levels](../audit/common.md#severity), for this viewpoint:

- **High**: with the large Meep, something done every day (opening, typing, adding, switching, receiving) takes more than five times its limit on each try, or the app or a request stops working because of the size: a crash, or a limit of Cloudflare's that a normal day passes.
- **Medium**: something done every day passes its limit, or something rare takes more than five times its limit.
- **Low**: something rare passes its limit; something is slow only above the large Meep; or bytes, rows or requests are spent for nothing that a user notices, and at least a tenth of a day's limit or of the first visit's download goes to them.

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- what happens once a limit of Cloudflare's is reached, and whether the owner is told: `audit-operations`. What each request uses, and how to use less, is yours.
- a loop or a retry that never ends: `audit-bugs` on one device, `audit-sync` when a failed request, a second tab or a second device starts it. How often something repeats on purpose is yours.
- code that is only hard to read: `audit-refactoring`
- what someone else could use up, or make slow for the owner: `audit-security`
- what the screen says during a wait: `audit-usability`. How long the wait is, and that a screen stands still, is yours.
- a comment or a document whose number is wrong: `audit-docs`. That the number no longer suits the app is yours.
- slow tests: `audit-tests`

## How to go through it

Take the parts one at a time. For each: read what the line under its heading names, run its script, go through its items, and write its findings and item lines to the report before you open the next part. For [`missing-items.ts`](../audit/common.md#the-report), the viewpoint is `performance`.

When the scope is what changed, run all the scripts at both commits, in the same hour, and follow what differs. Cloudflare's limits change without the code: part 6 stays in.

For an item that a script doesn't answer:

1. Read the code, and say what grows with the memos, the cards shown or the time a tab stays open.
2. Measure that with few and with many, by an example from [trying-out.md](trying-out.md).
3. When it passes a limit, find the function that takes the time or the query that reads the rows.
4. Try the smallest change, and measure again.

## The scripts

Run these from the worktree's root, one at a time. They print what they measured and don't judge it. Those that take a port need a free one of your own, build the app, and delete the checkout's local data: in a checkout that someone develops in, ask first. The minutes are those of a slow computer with two cores.

- **Opening** (parts 1 and 7, up to 5 minutes): `node .claude/skills/audit-performance/scripts/page/start.ts <port>` prints each file of the first visit with its size and the share that ran, then how long opening takes the first time, again and offline.
- **The first sync** (part 5, 3 minutes): `node .claude/skills/audit-performance/scripts/page/first-sync.ts <port>` prints how long a new device takes to show a first memo, to show the newest and to store all, with three numbers of memos. A proposal that shows old memos early helps only when the newest comes no later. Four times the memos in four times the time is as it should be; sixteen times the time means that the work grows with the square.
- **Using** (part 2, up to 5 minutes each): `node .claude/skills/audit-performance/scripts/page/use.ts <port> edit` and the same with `screens` print for each action how long its answer took (`wait`), the longest stop, the work in all, the layouts and the elements added. Opening a screen the first time and again are separate lines, each measured once.
- **Staying open** (part 4, 2 minutes): `node .claude/skills/audit-performance/scripts/page/idle.ts <port>` prints what the page does when left alone, and its memory after each round through the screens.
- **The Worker's CPU time** (part 6, 3 minutes): `node .claude/skills/audit-performance/scripts/server/server-cpu.ts <port>` prints it for each request and the daily jobs, and the functions that take the most. It comes from the profiler of the Worker, so that waiting for D1 isn't in it. It is counted in steps of 2 ms.
- **Queries and rows** (part 6): `node .claude/skills/audit-performance/scripts/server/server-usage.ts` prints queries, statements, rows, R2 operations and the size of the answer for the same requests. What [`usage.ts`](../audit/running-the-app.md#what-a-job-or-a-request-uses) says about these numbers holds here.
- **Limits** (part 6): `node .claude/skills/audit/scripts/limits.ts <folder>` fetches Cloudflare's pages and prints the rows of their tables. Read the text of the saved page before you rely on a row.
- **What the files hold** (part 7): `node .claude/skills/audit-performance/scripts/parts.ts` prints how much of each JS file comes from each package and folder. `(other)` is what no source map leads back to, mostly the HTML of the components. It leaves a build without the name `a` behind: [build again](../audit/running-the-app.md#build-it) before you use the app.

To measure a request that isn't in the list, add it to [`requests.ts`](scripts/server/requests.ts) in the worktree, and undo that at the end: both scripts for the server send it.

## When something is missing

- **The network**: `limits.ts` and web.dev need it. `limits.ts` says for each page whether there was no connection or the host refused. When the pages can't be read, use the limits in the table above and Cloudflare's last known ones for the free plan, read on 2026-12-25: 10 ms of CPU time for a request and for a run of the daily jobs, 100,000 requests a day, and 5 million rows read in D1 a day. Say so in the report, and list under "For a person" to look whether they still hold.
- **Chromium, or a way to run the app**: install Chromium as the [setup](../../../docs/CONTRIBUTING.md#development) says. When that doesn't help, or the app can't be run, do parts 6 and 7, which need no browser, apart from `run` and the CSS that nothing uses, and list the others as unchecked.
- **The Worker's profiler** (`Found no profiler of the Worker`): the script reads its address from the server's `/__debug` page, which is missing while `VSCODE_INSPECTOR_OPTIONS` is set: unset it and run the script again. When it stays, an update of Cloudflare's Vite plugin may have changed the page: list P73 for a person.
- **A real phone and a deployed Meep**: always missing. See the next section.

## For a person

List what only a real device or a deployed Meep shows, with the steps and what is expected. Of these, take the ones that an item or a finding depends on:

1. Opening, typing and scrolling on an older phone with thousands of memos, and Safari on an iPhone in particular: nothing here measures its engine.
2. The CPU time of the first sync and of the daily jobs in Cloudflare's dashboard, for a Meep with thousands of memos.
3. The first visit over a mobile network.
4. The battery used by an hour with the app open.

Never fill the Meep that someone uses to try this: a separate one is set up as [`audit-operations`](../audit-operations/SKILL.md#for-a-person) describes.

## The references

Read them anew in each run, since they change.

- [Core Web Vitals](https://web.dev/articles/vitals), and how to [make long tasks shorter](https://web.dev/articles/optimize-long-tasks)
- Workers: [limits](https://developers.cloudflare.com/workers/platform/limits/) and [measuring CPU time](https://developers.cloudflare.com/workers/observability/dev-tools/cpu-usage/)
- D1: [limits](https://developers.cloudflare.com/d1/platform/limits/), [pricing](https://developers.cloudflare.com/d1/platform/pricing/), which says what a row read is, and [indexes](https://developers.cloudflare.com/d1/best-practices/use-indexes/)
- R2: [pricing](https://developers.cloudflare.com/r2/pricing/)
- Svelte: [`$state.raw` and `$state`](https://svelte.dev/docs/svelte/$state)

[left-out.md](left-out.md) says what the criteria leave out and why.
