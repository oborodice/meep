# Measuring what the scripts don't: Meep

What holds here beyond [Measuring what the scripts don't](../../skills/audit-performance/trying-out.md), by its headings. What builds the SQL is Drizzle, whose `query.toSQL()` gives it. Every example starts from this:

```ts
import { goTo } from "./.agents/project/audit/scripts/app.ts";
import * as meep from "./.agents/project/audit-performance/app.ts";
import { withApp } from "./.agents/skills/audit-performance/scripts/page/open-app.ts";
import { costOf } from "./.agents/skills/audit-performance/scripts/page/page-cost.ts";

const PORT = 4473; // a free port of your own
// deletes the checkout's local data, unless the port can't be used; once is enough while the code stays the same
await meep.prepare(PORT);

await withApp(meep, PORT, meep.many, async ({ newTab, signInFilled }) => {
  const tab = await newTab();
  await signInFilled(tab);

  // what you measure
  const act = () => goTo(tab, "ゴミ箱");
  console.log(await costOf(tab, act));
});
process.exit(); // the timer that ends a forgotten script keeps it running
```

- `withApp(meep, port, memos, use)` fills the local D1 with that many memos, starts the server and a browser, and stops both at the end.
- `newTab()` opens a new device with the CPU slowed to a phone's speed, or as it is with `{ slow: false }`, and answers each request for an image with a drawn one: a `PUT` too, so that no image reaches the server and the app may send it again. The browser's HTTP cache is off then. For an item about sending images or about the cache, take the route away with `tab.context().unrouteAll()`: the images of the filled data are missing then.
- `signInFilled(tab)` signs in and puts the memos on the device without the first sync.
- `costOf` returns the times and counts that `use.ts` prints.
- For few memos, put `meep.few` in place of `meep.many`.

## Where the time goes

Build with `meep.prepare` as it is:

```ts
import { devtoolsOf } from "./.agents/project/audit/scripts/app.ts";
import { cpuTimeOf } from "./.agents/skills/audit-performance/scripts/server/worker-profile.ts";

const devtools = await devtoolsOf(tab);
await devtools.send("Profiler.enable");
await devtools.send("Profiler.start");
await costOf(tab, act);
const { profile } = await devtools.send("Profiler.stop");
const { ms, functions } = cpuTimeOf(profile, Infinity); // the Worker's limit for a step doesn't hold for a page
const longest = [...functions].toSorted(([, a], [, b]) => b - a).slice(0, 15);
console.log(ms, longest);
```

To see the real names, build with `MEEP_BUILD_ID=a npx vite build --mode preview --minify false`, after `meep.prepare`. Build again with `meep.prepare` before you measure memory.

## The font

The app's list of fonts names no Japanese one. Run `use.ts <port> screens` as it is and once more with the font named in `newTab` in the worktree's [`open-app.ts`](../../skills/audit-performance/scripts/page/open-app.ts). The app's CSP blocks a `<style>`.

## Many changes at once

`sendMemos` puts changes on the server without the page, which then gets all of them with one pull:

```ts
import { sendMemos, sync, untilShown } from "./.agents/project/audit/scripts/app.ts";
import { memoId } from "./.agents/project/audit-performance/scripts/large-data.ts";

const other = await newTab(); // a second device
await signInFilled(other);
// the oldest memos, and at the end the newest, which the screen shows
const ids = Array.from({ length: 999 }, (_, i) => memoId(meep.many - 1 - i));
const changes = [...ids, memoId(0)].map((id, i) => ({ id, body: `直した${i}` }));
await tab.context().setOffline(true);
await sendMemos(other, changes);
console.log(
  await costOf(tab, async () => {
    await tab.context().setOffline(false);
    await sync(tab);
    await untilShown(tab, "直した999", 600_000);
  }),
);
```

Sending a thousand takes from ten seconds to two minutes. `untilShown` waits for what shows the last step. Without the 600 seconds, it gives up after two minutes.

For memos deleted for good, delete each on the server in place of `sendMemos`, with `BUILD_HEADER` from [`app.ts`](../audit/scripts/app.ts): ``await other.request.delete(new URL(`/api/app/memos/${id}`, other.url()).href, { headers: { [BUILD_HEADER]: "a" } })``. See that each answer is `ok()`: it doesn't throw.

For a category with 1,000 memos, the large Meep has ten with 500 each: move more in with `sendMemos`, or measure 500 and say so.

## A slow connection

To keep the answers of the API back:

```ts
import { CARD } from "./.agents/project/audit/scripts/app.ts";
import { intercept } from "./.agents/skills/audit/scripts/app/failures.ts";
import { startOf } from "./.agents/skills/audit-performance/scripts/page/page-cost.ts";

await intercept(tab.context(), "**/api/app/**", async (route) => {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  await route.continue();
});
console.log(await startOf(tab, () => tab.reload(), CARD));
```

This is the first sync through a slow connection, with the `url` and `data` that `withApp` passes:

```ts
import { CARD, signIn } from "./.agents/project/audit/scripts/app.ts";
import { untilStored } from "./.agents/project/audit/scripts/contents.ts";
import { lastSeq } from "./.agents/project/audit-performance/scripts/large-data.ts";
import { connectSlowly } from "./.agents/skills/audit/scripts/app/slow-connection.ts";

const connection = await connectSlowly(url); // 1.6 Mbit/s
const phone = await newTab({ slow: false });
await phone.goto(connection.url);
const start = performance.now();
const log = (what: string) => console.log(what, Math.round(performance.now() - start));
phone.on("request", (request) => {
  if (request.url().includes("/api/app/changes?")) log(request.url()); // from `memosSince=0` again: starts all over
});
await signIn(phone);
const firstMemo = phone.locator(CARD).first().waitFor({ timeout: 0 });
const shown = firstMemo.then(() => log("first memo shown"));
connection.cutAfter(3_000_000).then(() => log("cut")); // leave this out to measure without a cut
await untilStored(phone, lastSeq(data));
log("all stored");
await shown;
await connection.stop();
```

## Images

```ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composer } from "./.agents/project/audit/scripts/app.ts";
import { attach, drawPhoto } from "./.agents/skills/audit/scripts/app/files.ts";

const asked: string[] = [];
tab.on("request", (request) => {
  if (request.url().includes("/api/app/images/")) asked.push(request.url());
});
// the most images that a memo takes, drawn in another tab, whose CPU isn't slowed
const folder = mkdtempSync(join(tmpdir(), "photos-"));
const painter = await newTab({ slow: false });
const photos: string[] = [];
for (let i = 0; i < 10; i++) photos.push(await drawPhoto(painter, join(folder, `${i}.jpg`)));
console.log(await costOf(tab, () => attach(composer(tab), photos)));
rmSync(folder, { recursive: true });
```

## Memory

```ts
import { memoryOf, untilQuiet } from "./.agents/skills/audit-performance/scripts/page/page-cost.ts";

for (let round = 0; round < 5; round++) {
  for (let i = 0; i < 10; i++) await openAndClose(tab); // the dialog, the viewer, the menu
  await untilQuiet(tab);
  console.log(await memoryOf(tab));
}
```

For a memo added and moved to the trash, with `write`, `cardWithBody` and `trashButton` of `app.ts`, a round is this. The notice that offers to undo it stays as long as its button has the focus, so Esc closes it:

```ts
let added = 0;
async function addAndTrash() {
  for (let i = 0; i < 10; i++) {
    const body = `メモ${added++}`;
    await write(tab, body);
    await trashButton(await cardWithBody(tab, body)).click();
  }
  await tab.keyboard.press("Escape");
  await tab.locator("[data-undo-trash]").waitFor({ state: "detached" });
  await untilQuiet(tab);
}

for (let round = 0; round < 5; round++) {
  await addAndTrash();
  console.log(await memoryOf(tab));
}
```

To see what holds what stays:

```ts
import {
  growthBetween,
  takeHeap,
} from "./.agents/skills/audit-performance/scripts/page/heap-growth.ts";

await addAndTrash(); // what fills once isn't growth
const before = await takeHeap(tab);
for (let round = 0; round < 3; round++) await addAndTrash();
console.log(growthBetween(before, await takeHeap(tab)));
```

## A hidden tab

```ts
import {
  setVisibility,
  watchActivity,
} from "./.agents/skills/audit-performance/scripts/page/hidden-tab.ts";

const hidden = await newTab({ slow: false });
const during = await watchActivity(hidden.context());
await signInFilled(hidden);
// longer than the app waits for an answer (API_TIMEOUT_MS)
console.log("visible", await during(35_000));
await setVisibility(hidden, "hidden");
console.log("hidden", await during(35_000));
```

## How a query is answered

Fill the database as `withApp` does:

```ts
import { openD1 } from "./.agents/skills/audit/scripts/app/local-d1.ts";
import * as meep from "./.agents/project/audit-performance/app.ts";

meep.fill(meep.many);
const d1 = openD1();
const explain = (sql: string) =>
  console.log(
    d1
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all()
      .map(({ detail }) => detail),
  );
explain("SELECT * FROM memos WHERE seq > 5 ORDER BY seq");
d1.close();
```
