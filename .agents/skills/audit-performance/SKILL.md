---
name: audit-performance
description: Audit how long the user waits and what each request costs, with little data and with that of years, by measuring the built app on a slowed CPU and the server against local data, and report findings with the numbers. Only a person starts it, or the audit skill.
argument-hint: "[changed since <commit>]"
disable-model-invocation: true
---

# Performance

First read `.agents/project/audit-performance.md` in the root of the project, if it exists: it says what holds there beyond this page, such as the scripts that measure its app.

You look for the moments when someone waits, and for work that grows with the number of entries. Most waits don't show on a developer's own few entries, so each question is asked twice: with few, and with those of someone who has used the app for years.

Read these next, and follow them:

- [common.md](../audit/common.md): how to go through the criteria, what a finding needs, and the report
- the items, in seven parts, which `node <skills>/review-pr/scripts/what-to-read.ts --viewpoint performance` prints from [criteria/performance.md](../criteria/performance.md), [stack/performance.md](../criteria/stack/performance.md) and the project's own criteria
- [trying-out.md](trying-out.md): the functions that measure, and how to measure what no script does
- [running-the-app.md](../audit/running-the-app.md): the functions that drive the app

## The large data

How much it is stands in the project's own criteria, and `audit-operations` judges by it too. Where it stands nowhere, reckon what one person gathers in years of use, and give the numbers in the report. Make the same entries each time, and a small part of them for the comparison. When something is slow only above that, report the number at which it is, as a low finding.

## The limits

They stand at the top of the [criteria](../criteria/performance.md). Which of Cloudflare's are meant stands in [stack/](../criteria/stack/performance.md), and which plan's in the project's own criteria. Read those of Core Web Vitals and of Cloudflare anew in each run ([the references](#the-references)). When a page gives another number, that one counts, and it is worth a line under "The skill".

### What the numbers mean

- **Counts** (requests, queries, rows, bytes, layouts, elements) are the same in each run, apart from a few layouts. A count that grows with the entries though the answer doesn't is worth following, and one run is enough.
- **Times** depend on this machine and on what else it does: the same run can take twice as long an hour later. [`slowDownToPhone`](trying-out.md) measures how fast it is, slows the page's CPU to the speed of a mid-tier phone, [as Lighthouse advises](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md), and prints by how much. Opening and using the app are measured with it, the rest without. Work in a Web Worker isn't slowed either: what moves there looks faster than it is on a phone. A time is the median of several runs, given with the shortest and the longest.
- A time is a finding when the large data passes the limit in two measurements, the few entries don't, and you can name the code that takes it. When the few pass it too, look at both: the machine may be slow, or the work doesn't depend on the entries. Settle that with [a profile](trying-out.md#where-the-time-goes), which gives the share of each function.
- A time that passes the limit by less than half, or whose spread reaches back under it, is unproven here. List it under "For a person", with the steps for a real phone.
- When runs lie on both sides of a limit, or of the line between two levels, measure three more times with the same slowdown. If they still do, the finding is unproven, and of two levels the lower one holds: name the other, and what would settle it.
- On Linux, laying out Japanese text can take several times as long as elsewhere. See [The font](trying-out.md#the-font) before the first measurement.
- The Worker's CPU time here isn't Cloudflare's. Under half of the limit it passes, above twice the limit it is a finding, and between the two it goes under "For a person".
- Run nothing else beside a measurement: no tests, no build, no second script. Agents that measure, those who check a finding included, run one after another. When other agents share the machine, say so in the report. Compare few with large from the same run only.

## When something is a finding

Apart from the items below, it names the number of entries, what the user did, and how long they waited, or the limit of the platform's plan that is reached and how soon. Code that merely could be faster is none, and neither is a number that grows but stays far below the limit with the large data: write it in the item's line, so that the next audit can compare. For these, less is enough:

- For P52, what goes on and how often.
- For P55 and P56, the growth in each round and what holds it.
- For P100, the lines that break it and what they cost whoever changes them, as a low finding.
- For P9, P25, P43, P47, P51, P58, P63 to P65, P71, P75 and P82, the lines that break the item, also where only the reason that it wants in the code is missing, and what they cost, such as time, requests, rows or bytes. The finding is low, unless the levels below put that cost higher. All places that break the same item in the same way are one finding.

The proposal is measured too, unless it only adds a reason to the code: change the code, measure in the same way, give both numbers, and undo the change. The factor by which the CPU is slowed can differ from run to run: set the one that the first run printed (`fixSlowdown`) in every run that you compare, and take turns with and without the change.

The [levels](../audit/common.md#severity), for this viewpoint:

- **High**: with the large data, something done every day (opening, typing, adding, switching, receiving) takes more than five times its limit on each try, or the app or a request stops working because of the size: a crash, or a limit of Cloudflare's that a normal day passes.
- **Medium**: something done every day passes its limit, something rare takes more than five times its limit, or a run of the scheduled jobs passes a limit for one run (P74), by however much and however often. [What the numbers mean](#what-the-numbers-mean) says when a limit on CPU time counts as passed.
- **Low**: something rare passes its limit; something is slow only above the large data; or bytes, rows or requests are spent for nothing that a user notices, and at least a tenth of a day's limit or of the first visit's download goes to them.
- **Memory that keeps growing** (P55, P56, and P57 where it isn't met) is low by itself. It is higher only when what a month in an open tab adds, reckoned from the growth of one round, makes the app stop or something pass its limit, as above.

## What belongs to others

Each of these gets one line under "Outside the viewpoint":

- what happens once a limit of Cloudflare's is reached, and whether the owner is told: `audit-operations`. What each request and each run of the jobs uses, whether that run stays within the limits for one (P74), and how to use less, is yours.
- a loop or a retry that never ends: `audit-bugs` on one device, and the project's own viewpoint, if it has one, when a failed request, a second tab or a second device starts it. How often something repeats on purpose is yours.
- code that is only hard to read: `audit-refactoring`
- what someone else could use up, or make slow for the owner: `audit-security`
- what the screen says during a wait: `audit-usability`. How long the wait is, and that a screen stands still, is yours.
- a number, or another statement, that isn't true: in a comment about the code beside it `audit-refactoring` (C40), in a document or in a comment about another place `audit-docs` (W8). That a number is told rightly but no longer suits the app is yours (P99).
- slow tests: `audit-tests`

## How to go through it

Take the parts one at a time. For each: read what [Under each heading](#under-each-heading) names, run its script, go through its items, and write its findings and item lines to the report before you open the next part. For [`missing-items.ts`](../audit/common.md#the-report), the viewpoint is `performance`.

When the scope is what changed, make all the measurements at both commits, in the same hour, and follow what differs. Cloudflare's limits change without the code: part 6 stays in.

For an item that no script answers:

1. Read the code, and say what grows with the entries, the cards shown or the time a tab stays open.
2. Measure that with few and with many, as in [trying-out.md](trying-out.md).
3. When it passes a limit, find the function that takes the time or the query that reads the rows.
4. Try the smallest change, and measure again.

## The scripts

What to measure for each part. The scripts are in [`scripts/page/`](scripts/page/) and [`scripts/server/`](scripts/server/). How they fill, start and use the app stands in `.agents/project/audit-performance/app.ts`. Where the project has no such file, or it lacks what a script needs, the script stops and says what goes in it, as `--help` does: write that part in your worktree, and hand it over with the report. The scripts that take a port need a free one of your own, and delete the checkout's local data ([Bounds](../audit/common.md#bounds)). What no script measures, measure with the functions in [trying-out.md](trying-out.md). Measure one thing at a time.

- **Opening** (parts 1 and 7): `node <skills>/audit-performance/scripts/page/start.ts <port>` prints each file of the first visit with its size and the share that ran, then how long opening takes the first time, again and offline.
- **The first sync** (part 5): `node <skills>/audit-performance/scripts/page/first-sync.ts <port>` prints how long a new device takes to show a first entry, to show the newest and to store all, with three numbers of entries. A proposal that shows old entries early helps only when the newest comes no later. Four times the entries in four times the time is as it should be; sixteen times the time means that the work grows with the square.
- **Using** (part 2): `node <skills>/audit-performance/scripts/page/use.ts <port> <group>` prints for each action how long its answer took (`wait`), the longest stop, the work in all, the layouts and the elements added. Keep opening a screen the first time apart from opening it again.
- **Staying open** (part 4): `node <skills>/audit-performance/scripts/page/idle.ts <port>` prints what the page does when left alone, and its memory after each of five rounds through the screens.
- **The server's CPU time** (part 6): on Workers with Cloudflare's Vite plugin, `node <skills>/audit-performance/scripts/server/server-cpu.ts <port>` prints it for each request and job, with the functions that take the most. It takes the time from the profiler of the Worker ([`worker-profile.ts`](scripts/server/worker-profile.ts)), so that waiting for D1 isn't in it. It is counted in steps of 2 ms.
- **Queries and rows** (part 6): queries, statements, rows, operations of the file storage and the size of the answer for the same requests. On Workers with Vitest, `node <skills>/audit-performance/scripts/server/server-usage.ts` counts them with [`usage.ts`](../audit/running-the-app.md#what-a-job-or-a-request-uses), and what that page says about these numbers holds here.
- **Limits** (part 6): on Cloudflare, `node <skills>/audit/scripts/limits.ts <folder>` fetches Cloudflare's pages and prints the rows of their tables. Read the text of the saved page before you rely on a row.
- **What the files hold** (part 7): with Vite, `node <skills>/audit-performance/scripts/parts.ts` prints how much of each JS file comes from each package and folder, by the source maps of a build. What no source map leads back to is mostly the HTML of the components.

### Under each heading

What has to hold stands in the criteria. An item that names a time is judged by the median that a script prints, and one that names a count by the count.

- **Part 1**: read the page's HTML, what starts the app, the Service Worker and the configuration of the build. Measure opening.
  - For P3, compare opening offline with opening again: a difference beyond the spread means that something waits for a request to fail. For P2, also hold the API's answers as in [A slow connection](trying-out.md#a-slow-connection).
  - For P5, take `free` and `longest stop`; for P7, `shift`. For P8, list the requests in order with what each waits for.
  - For P9, take the share of each file that ran, and name what didn't run and is large. Then load that later, and compare opening through [a slow connection](trying-out.md#a-slow-connection).
  - For P10, read where the headers are set, and look at those that the built app sends, also for a file that is missing. For P12, build twice with a small change between, and compare the file names that the Service Worker lists.
- **Part 2**: read the code that holds the entries, the list and the components of a card. Measure using the app.
  - For P36, count them after many cards, and measure one event.
  - For P23 and P35, `layouts` shows how often the page is laid out, and [a profile](trying-out.md#where-the-time-goes) how much that takes.
  - For P29, try old entries too, as in [Many changes at once](trying-out.md#many-changes-at-once). For P32, try a tenth of the large data and all of it, and compare the times.
  - For P38, put the entries that the large data lacks into the device's database: typing or pasting tens of thousands of lines can take minutes. What is done with such an entry counts as rare.
- **Part 3**: read the code for images, on the device and on the server. Try it as in [Images](trying-out.md#images). For P41, scroll the large data to many cards; for P48, count the object URLs before and after that.
- **Part 4**: read the timers (`setInterval`, `setTimeout`) in the app's code, and what syncs. Measure staying open.
  - For P51, multiply the requests by the hours of the large data's devices. For P52, see [A hidden tab](trying-out.md#a-hidden-tab). For P56, repeat each 50 times, in five rounds of ten, as in [Memory](trying-out.md#memory).
- **Part 5**: read the code of the device's database and the code that sends. Measure the first sync, and the size of each answer. For P66, list each place, with the time it takes large: in IndexedDB, look for `getAll`. For P62, use [a slow connection](trying-out.md#a-slow-connection) of 1.6 Mbit/s, which is [Lighthouse's slow 4G](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md), and say how long nothing shows.
- **Part 6**: read the tables and every query. Measure the server's CPU time, the queries and the rows, and run `limits.ts`.
  - For P72, multiply by how often the large data's devices send them in a day. For P73, the machine isn't Cloudflare's: see [What the numbers mean](#what-the-numbers-mean).
  - For P74, no script lets a large group expire or measures the memory: add the group to the filled database, and reckon the memory from what a job holds at once.
  - For P76, run `EXPLAIN QUERY PLAN` as in [How a query is answered](trying-out.md#how-a-query-is-answered). For P84, only a deploy measures the startup time: list it for a person, with the size of the Worker's bundle.
  - For P78, add the rows that ten years leave to the filled database.
- **Part 7**: take the files from the measurement of opening.
  - For P91, look at what the files hold. For P95, use the browser's [coverage over every screen](trying-out.md#what-no-screen-uses), and count what Tailwind's word matching adds.
  - For P98, compare the sizes at the last release with now, and name the change behind each kB; that answers P101 too. Its reason stands in its pull request, which [Bounds](../audit/common.md#bounds) lets you read.

## When something is missing

- **The network**: `limits.ts` and web.dev need it. `limits.ts` says for each page whether there was no connection or the host refused. When the pages can't be read, use the limits in the criteria and the last known ones of Cloudflare's free plan, which follow. Say so in the report, and list under "For a person" to look whether they still hold.
  - Read on 2026-12-25: 10 ms of CPU time for a request and for a run of the daily jobs, 100,000 requests a day, and 5 million rows read in D1 a day.
  - For K52 of `audit-operations`, read on 2027-01-01: 100,000 rows written in D1 a day.
  - For P75, read on 2027-01-01: 1,000 queries in D1 each time the Worker runs. A `batch()` counts as one.
  - For P74, read on 2027-01-02, for one run: 15 minutes, 128 MB of memory, 50 subrequests and 1,000 to Cloudflare's own services. In D1, 30 seconds for a query or a whole batch, and 100 KB for a statement.
  - For P80, read on 2027-01-01: 1 million operations of class A and 10 million of class B in R2 a month. Writing (`PutObject`), listing (`ListObjects`), copying and the steps of a multipart upload are class A, `GetObject` and `HeadObject` are class B, and `DeleteObject` is free.
  - For P84, read on 2027-01-02: 1 second for the startup.
- **Chromium, or a way to run the app**: install Chromium as the project's setup says. When neither that nor [another build](../audit/running-the-app.md#drive-it-with-a-script) helps, or the app can't be run, do parts 6 and 7, which need no browser, apart from the CSS that nothing uses, and list the others as unchecked.
- **The Worker's profiler** (`Found no profiler of the Worker`): the script reads its address from the server's `/__debug` page, which is missing while `VSCODE_INSPECTOR_OPTIONS` is set: unset it and run the script again. When it stays, an update of Cloudflare's Vite plugin may have changed the page: list P73 for a person.
- **A real phone and a deployed app**: always missing. See the next section.

## For a person

List what only a real device or a deployed app shows, with the steps and what is expected. Of these, take the ones that an item or a finding depends on:

1. Opening, typing and scrolling on an older phone with thousands of entries, and Safari on an iPhone in particular: nothing here measures its engine.
2. The CPU time of the first sync and of the daily jobs in Cloudflare's dashboard, for an app with thousands of entries.
3. The first visit over a mobile network.
4. The battery used by an hour with the app open.

Never fill the copy that someone uses to try this: a separate one is set up as [`audit-operations`](../audit-operations/SKILL.md#for-a-person) describes.

## The references

Read them anew in each run, since they change.

- **What a person waits for** (parts 1 to 3): [Core Web Vitals](https://web.dev/articles/vitals), chosen because anyone can measure its three numbers, and because their limits [rest on what people notice and on what sites reach](https://web.dev/articles/defining-core-web-vitals-thresholds). From the same site, how to keep each limit ([LCP](https://web.dev/articles/optimize-lcp), [INP](https://web.dev/articles/optimize-inp), [CLS](https://web.dev/articles/optimize-cls)), [long tasks](https://web.dev/articles/optimize-long-tasks) and [images](https://web.dev/learn/performance/image-performance).
- **Drawing the page** (P33, P34): Svelte's [best practices](https://svelte.dev/docs/svelte/best-practices), chosen because they come from Svelte's authors.
- **The server** (part 6): Cloudflare's own pages, chosen because Cloudflare sets the limits and prices:
  - Workers: [limits](https://developers.cloudflare.com/workers/platform/limits/) and [measuring CPU time](https://developers.cloudflare.com/workers/observability/dev-tools/cpu-usage/)
  - D1: [limits](https://developers.cloudflare.com/d1/platform/limits/), [pricing](https://developers.cloudflare.com/d1/platform/pricing/), which says what a row read is, and [indexes](https://developers.cloudflare.com/d1/best-practices/use-indexes/)
  - R2: [pricing](https://developers.cloudflare.com/r2/pricing/)
- **The criteria's own**, since no guide covers them: years of data, a tab that stays open, the data on the device, the Service Worker and the reason for growth.

[left-out.md](left-out.md) says what the criteria leave out and why.
