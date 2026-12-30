# Performance

Seven parts. "Large" means the [large Meep](../skills/audit-performance/SKILL.md#the-large-meep), "few" the same with 200 memos, and "the limits" those in [SKILL.md](../skills/audit-performance/SKILL.md#the-limits). An item that names a time is judged by the median a script prints, and one that names a count by the count.

## Part 1: opening the app

From [Core Web Vitals](https://web.dev/articles/vitals) (LCP and CLS) and [Client data and sync](../../docs/ARCHITECTURE.md#client-data-and-sync). Read `index.html`, `src/main.ts`, `src/App.svelte`, `sw/sw.ts` and `vite.config.ts`. Run [`start.ts`](../skills/audit-performance/SKILL.md#the-scripts).

- **P1**: First visit, few and large: the sign-in screen shows within the limit. It needs no data, so it doesn't wait for a request to the API or for IndexedDB to be read.
- **P2**: Opened again, large: the first memos show within the limit. They come from IndexedDB, and nothing before them waits for the network.
- **P3**: Opened offline, large: as fast as online. Compare `offline` with `again`: a difference beyond the spread means that something waits for a request to fail.
- **P4**: Opened on a connection that answers slowly: hold the API's answers as in [A slow connection](../skills/audit-performance/trying-out.md#a-slow-connection). The memos show as early as without it.
- **P5**: From the first memo shown until the page is free (`free`), a tap or a letter waits no longer than the limit for an answer: `longest stop` shows it.
- **P6**: How the time to open grows from few to large. Name the step that grows: reading IndexedDB, making the lists, or drawing. What is drawn at the start doesn't depend on the number of memos.
- **P7**: Nothing moves while the app opens: `shift` stays within the limit on a first visit, again and offline, and on a phone's screen with images in the first cards.
- **P8**: Every request before the memos show is needed for that. List them in order with what each waits for: one that starts only after another ended, though it needs nothing from it, makes the wait longer by a round trip.
- **P9**: What isn't needed to show the first memos (the image viewer, making images smaller, dialogs) doesn't hold up the start: neither its download nor its evaluation lies before the first memo.
- **P10**: The files with a hash in their name are cached for good by the browser, and `index.html` isn't. Read `public/_headers`, and look at the headers that the built app sends.
- **P11**: The Service Worker's own work at the start: its installation begins after the first memos show or doesn't delay them, and opening from the cache reads no file that isn't used.
- **P12**: An update: what a device downloads again after a release that changed one component. Build twice with a small change between, and compare the file names that the Service Worker lists.

## Part 2: using it with many memos

From [Core Web Vitals](https://web.dev/articles/vitals) (INP), [long tasks](https://web.dev/articles/optimize-long-tasks) and Svelte's [`$state.raw`](https://svelte.dev/docs/svelte/$state). Read `src/lib/memos/memos.svelte.ts`, `src/lib/by-id.ts`, `src/lib/memos/IncrementalList.svelte` and the card's components. Run [`use.ts`](../skills/audit-performance/SKILL.md#the-scripts).

- **P21**: Typing a letter in the composer, large: within the limit, and as fast as with few.
- **P22**: Typing a letter in a card, short and long, large: the same. What runs for each letter touches that card only: neither the list, the other cards nor the number of memos.
- **P23**: Typing after 200 cards were shown: the same. The cards out of sight aren't laid out again for each letter; `layouts` shows how often, and [a profile](../skills/audit-performance/trying-out.md#where-the-time-goes) how much.
- **P24**: Adding, trashing and bringing back a memo, large: within the limit.
- **P25**: Opening a category, the trash and all the memos again, large: within the limit. Cards that were made before are made anew only where the code gives a reason.
- **P26**: Scrolling to the next cards: 50 more come before the end of the list is reached at a normal speed, and making them stops the page no longer than the limit.
- **P27**: Turning the phone or changing the window's width after 200 cards: the time grows with the cards shown, not with all the memos, and stays within the limit.
- **P28**: One change that arrives while someone types: `receive a change` stays within the limit, large, and draws again only the card that changed.
- **P29**: A thousand changes that arrive at once, such as after a week offline: the page stops no longer than the limit for the first sync. Try it with old memos too, as in [Many changes at once](../skills/audit-performance/trying-out.md#many-changes-at-once): where a memo stands in the list can change what it costs.
- **P30**: Deleting a category with 1,000 memos, on the device that does it and on another that receives it: within the limit for something done once. The same 30 days later, when the daily jobs have deleted those memos for good and a device receives that.
- **P31**: What is computed again from all the memos (filtering, sorting, counting) for one change: list each place, and what it costs large. One that runs for each letter or every few seconds is a finding when it passes the limit.
- **P32**: Work per memo inside a loop over all the memos (a search by ID, an insertion that moves the rest) grows with the square: try it with 1,000 and 10,000, and compare the times.
- **P33**: Values that are always replaced as a whole and are large (a list from the server, an image) are `$state.raw`, or making them deeply reactive costs nothing that can be measured.
- **P34**: `$effect`, `$derived` and `{#key}`: none runs or draws again for a change that it doesn't use. Look at those in components that exist once per card first.
- **P35**: Reading a size (`scrollHeight`, `getBoundingClientRect`, `getComputedStyle`) after a write in the same task, in a loop over cards: the browser lays out the page once for each. `layouts` in the script's output counts them.
- **P36**: Listeners for `scroll`, `resize`, `pointermove` and `keydown`, and every `ResizeObserver` and `IntersectionObserver`: how many there are after 200 cards, and what one event costs then.
- **P37**: Animations and transitions change only `transform` and `opacity`, or run on something small, so that scrolling stays smooth while they run.
- **P38**: The longest memo that the app accepts: typing at its start and its end, opening it, and its links being marked, within the limit.

## Part 3: images

From `shared/image.ts`, where the sizes and the quality are set, and [images on web.dev](https://web.dev/learn/performance/image-performance). Read `src/lib/images/`, `src/lib/memos/card/CardThumbnails.svelte` and `worker/app/images.ts`. Try them as in [Images](../skills/audit-performance/trying-out.md#images).

- **P41**: A card's images load only near the screen. Scroll the large Meep to 200 cards: the requests are those of the cards passed, each image once.
- **P42**: An image that the device already has is never downloaded again: reload, switch screens, and open the viewer twice.
- **P43**: The thumbnail is large enough for the place where it is shown at a phone's pixel density, and no larger than the code's reason for its size says.
- **P45**: Attaching the most images at once, 12 megapixels each: the page answers a tap within the limit while they are made smaller, and says what it is doing.
- **P46**: How many images are made smaller, sent and downloaded at the same time: a limit exists where memory or the connection needs one. A 12-megapixel image takes 48 MB while it is open.
- **P47**: Opening the viewer and going to the next image: the image shows at once when the device has it, and the neighbor is there before the swipe ends, or the code says why not.
- **P48**: What an image keeps in memory after it left the screen: object URLs, bitmaps and canvases are released. [Count the object URLs](../skills/audit-performance/trying-out.md#images) before and after scrolling through 200 cards.

## Part 4: staying open

From how a Meep is used: a tab that stays open for days on a computer, and a phone that runs on its battery. Read the timers (`setInterval`, `setTimeout`) in `src/` and `shared/`, and `src/lib/sync/sync.ts`. Run [`idle.ts`](../skills/audit-performance/SKILL.md#the-scripts).

- **P51**: Left alone and visible: each request, timer and drawing that repeats has a reason in the code, and the interval that this reason gives. Multiply the requests by the hours of the large Meep's three devices.
- **P52**: Hidden: no request, timer or animation goes on, apart from what sends the outbox.
- **P53**: Several tabs of one device: together they ask the server as often as one tab.
- **P54**: Offline, or while the server fails: the attempts become rarer, up to a limit that the code sets, and one success doesn't start all the waiting ones at once.
- **P55**: Memory after going through every screen a second time is that after the first time: `idle.ts` prints five rounds, in MB and nodes. Nodes that still grow by the same number in the last rounds are never given back.
- **P56**: The same for what is opened and closed: the viewer, dialogs, menus, the undo message, a card added and deleted. Repeat each 50 times, as in [Memory](../skills/audit-performance/trying-out.md#memory).
- **P57**: Lists and maps in the stores that only grow (IDs that were seen, failed images, edit histories): what a tab open for a month holds, at 100 changes a day.
- **P58**: Memory with the large Meep open: what each memo costs, and whether anything is held twice, such as a copy per screen or the text in an edit history.
- **P59**: Animations that run without an end (spinners, pulses) exist only while something is really going on.

## Part 5: the data on the device and on its way

From [Client data and sync](../../docs/ARCHITECTURE.md#client-data-and-sync) and `shared/db/`. Read `shared/db/`, `shared/send.ts` and `shared/api.ts`. [`first-sync.ts`](../skills/audit-performance/SKILL.md#the-scripts) prints how long the first sync takes, `server-usage.ts` the size of each answer.

- **P61**: The first sync, large: the page stops no longer than the limit, the first memos show within it, and the screen says that the rest is on its way.
- **P62**: The same on a phone's connection: through [a slow connection](../skills/audit-performance/trying-out.md#a-slow-connection) of 1.6 Mbit/s, which is [Lighthouse's slow 4G](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md). Say how long nothing shows, and whether a connection that is cut starts it all over.
- **P63**: Bytes that a device receives and never uses: fields it drops, memos that were deleted before it signed in, changes that it sent itself.
- **P64**: One edit: how many transactions and rows IndexedDB writes, and how many requests follow. In a card, each letter writes the text alone (`keepUnsaved`). A pause saves, and so do 3 seconds of typing without one (`MAX_SAVE_WAIT_MS`); right before it, each save writes the text alone once more. In the composer each change is written, but not the images again.
- **P65**: An edit of a memo with a long text or ten images sends what changed. What it sends besides has a reason in the code.
- **P66**: Reading everything from a store (`getAll`) where one row or a count would do, and transactions that stay open longer than they need: list each, with the time it takes large.
- **P67**: The outbox with 1,000 entries, after a week offline: sending the next one doesn't read them all each time, or that costs less than the request itself. Say how long emptying it takes.
- **P68**: Writing 10,000 received memos happens in as few transactions as the code can keep correct, and typing works meanwhile.
- **P69**: What is told to the other tabs for each change is small (an ID, not the memo), and five tabs open don't each do the work that one could.

## Part 6: the server

From [Platform](../../docs/ARCHITECTURE.md#platform), D1's [limits](https://developers.cloudflare.com/d1/platform/limits/) and [use of indexes](https://developers.cloudflare.com/d1/best-practices/use-indexes/), and Workers' [limits](https://developers.cloudflare.com/workers/platform/limits/). Read `worker/schema.ts`, `worker/synced.ts` and every query in `worker/`. Run `server-usage.ts`, `server-cpu.ts` and [`limits.ts`](../skills/audit-performance/SKILL.md#the-scripts).

- **P71**: Each request's rows read, few and large: they grow only where the answer grows. A request that reads rows it doesn't return needs a reason in the code.
- **P72**: The requests that repeat (nothing new to receive): the fewest queries and rows that can answer them. Multiply by how often three devices send them in a day, and compare with the day's limits.
- **P73**: Each request's CPU time, large, within the limit of the free plan for one request. The machine isn't Cloudflare's: see [What the numbers mean](../skills/audit-performance/SKILL.md#what-the-numbers-mean).
- **P74**: The daily jobs, large: queries, rows, R2 operations and CPU time, few and large. Name what grows, and up to how many memos and images it stays within the limits.
- **P75**: Queries inside a loop, and queries one after another that could share a batch: list each with the number of round trips, and what they depend on.
- **P76**: Every query in `worker/` uses the index that it was meant to: run `EXPLAIN QUERY PLAN` as in [How a query is answered](../skills/audit-performance/trying-out.md#how-a-query-is-answered). A `SCAN` of a table that grows is right only where every row is needed.
- **P77**: Every index in `worker/schema.ts` is used by a query, since each costs a written row for each change.
- **P78**: Rows that stay for good (deleted memos and categories, sign-ins, failed sign-ins): what they cost each request and a new device after ten years, at ten deleted memos a day.
- **P79**: Each write: rows written, few and large the same. Compare them with the rows that have to change and their indexes.
- **P80**: R2 operations for each image: attaching, showing and deleting one. The expensive ones (class A on Cloudflare's [pricing page](https://developers.cloudflare.com/r2/pricing/)) are those that can't be avoided.
- **P81**: An image goes through the Worker as a stream or is small enough that holding it costs neither the memory nor the CPU limit: what the largest one accepted takes.
- **P82**: What signing in and checking the cookie cost: queries, rows written and CPU time, for each request that needs them.
- **P83**: `/api/v1`, large: the list's time, rows and size, with and without a category. A tool that asks every minute stays within the day's limits.
- **P84**: What runs before the first request in a new isolate (building the schemas, the routes): the startup time is within Workers' limit. Only a deploy measures it: list it for a person, with the size of the Worker's bundle.

## Part 7: the app's size

From [App size](../../docs/CODE.md#app-size) and [Comments](../../docs/CODE.md#comments) in CODE.md. `start.ts` prints the files, and `node scripts/bundle-size.ts` their sizes alone.

- **P91**: What the largest files hold, by package and folder: run [`parts.ts`](../skills/audit-performance/SKILL.md#the-scripts). Each package in it is used by the app, and in the part that is loaded.
- **P92**: The share of each file that ran until the first memos showed (`run`): name what didn't run and is large. It is a finding only when leaving it for later saves the time of P1 or P2 on the slow connection of P62.
- **P93**: The same code twice in the output: two versions of a package, a helper in two chunks, a polyfill for a browser that Meep doesn't support.
- **P94**: Code that no client runs: the server's packages, development checks, messages and data for tests.
- **P95**: CSS: rules that no element uses, by the browser's [coverage over every screen](../skills/audit-performance/trying-out.md#what-no-screen-uses). Count what [Tailwind's word matching](../../docs/CODE.md#conventions) adds.
- **P96**: The Service Worker keeps what opening offline needs, and no more: compare its list with the files that the screens load. Name each large file that few people use.
- **P97**: Fonts, icons and other files in `public/`: each is as small as its format allows, and used.
- **P98**: The growth since the last release: `node scripts/bundle-size.ts <tag>` against now. Name the change behind each kB, and whether its pull request gave the reason.
- **P99**: Measure again what the numbers in the code about speed rest on (how many cards at a time, how long to wait before saving, how often to ask, the sizes and quality of images): each still holds, and its comment or the commit that set it names the measurement.
