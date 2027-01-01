# Measuring what the scripts don't

Examples to change for each item. Write a script as [Drive it with a script](../audit/running-the-app.md#drive-it-with-a-script) says. Everything starts from this:

```ts
import { checkPort, goTo } from "./.agents/skills/audit/scripts/app/app.ts";
import { prepareEmpty } from "./.agents/skills/audit/scripts/app/prepare.ts";
import { MANY } from "./.agents/skills/audit-performance/scripts/large-data.ts";
import { withApp } from "./.agents/skills/audit-performance/scripts/page/open-app.ts";
import { costOf } from "./.agents/skills/audit-performance/scripts/page/page-cost.ts";
import { realShell } from "./scripts/shell.ts";

const PORT = 4473; // a free port of your own
await checkPort(PORT); // stops here when the port can't be used, before anything is deleted
prepareEmpty(realShell); // deletes the checkout's local data; once is enough while the code stays the same

await withApp(PORT, MANY, async ({ newTab, signInFilled }) => {
  const tab = await newTab();
  await signInFilled(tab);

  // what you measure
  const act = () => goTo(tab, "ゴミ箱");
  console.log(await costOf(tab, act));
});
process.exit(); // the timer that ends a forgotten script keeps it running
```

- `withApp(port, memos, use)` fills the local D1 with that many memos, starts the server and a browser, and stops both at the end. `newTab()` opens a new device with the CPU slowed to a phone's speed, or as it is with `{ slow: false }`, and answers each request for an image with a drawn one: a `PUT` too, so that no image reaches the server and the app may send it again. The browser's HTTP cache is off then. For an item about sending images or about the cache, take the route away with `tab.context().unrouteAll()`: the images of the filled data are missing then. `signInFilled(tab)` signs in and puts the memos on the device without the first sync.
- `costOf(tab, act)` waits until the page is quiet, acts, waits until it is quiet again, and returns the times and counts that `use.ts` prints. It says nothing about actions that go on by themselves, such as an animation.
- `await tab.keyboard.press("a")` returns only once the page has taken the letter, so that letters sent one after another fall between the stops and seem to wait less than they would. To type while the page is busy, send them without awaiting each.
- Do it five times and take the median, with `FEW` in place of `MANY` as well. Do it once before the first measurement: the first time, code is still being compiled.

## Where the time goes

A profile of the page, with the functions that took the most time. Build with `prepareEmpty` as it is: the names are short, but the place in the file leads to them.

```ts
import { devtoolsOf } from "./.agents/skills/audit/scripts/app/app.ts";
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

- `(program)` is the browser's own work: layout, style and painting. A layout that a script forces, by asking for a size after a change, counts for the function that asked, or for a line such as `get offsetHeight`.
- To see the real names, build without making the code smaller: `MEEP_BUILD_ID=a npx vite build --mode preview --minify false`, after `prepareEmpty`.

## The font

The app's list of fonts names no Japanese one, and leaves the choice to the system. On Linux, Chromium then searches one again and again, and laying out text can take three to five times as long as with a font it is told, even where Japanese fonts are installed. A finding about layout would be about this machine.

`fc-list :lang=ja family` prints the Japanese fonts of the machine. When it prints none, install one, or say in the report that the text is drawn as boxes. Run `use.ts <port> screens` as it is and once more with one of these fonts named. To name it, add this to `newTab` in the worktree's [`open-app.ts`](scripts/page/open-app.ts), before the page is opened:

```ts
await device.addInitScript(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('* { font-family: "IPAGothic" !important }');
  document.adoptedStyleSheets = [sheet]; // the app's CSP blocks a <style>
});
```

When the second run is much faster, leave the font named for all measurements, and say so beside the numbers.

## Many changes at once

`sendMemos` puts changes on the server without the page, which then gets all of them with one pull:

```ts
import { sendMemos, sync, untilShown } from "./.agents/skills/audit/scripts/app/app.ts";
import { memoId } from "./.agents/skills/audit-performance/scripts/large-data.ts";

const other = await newTab(); // a second device
await signInFilled(other);
// the oldest memos, and at the end the newest, which the screen shows
const ids = Array.from({ length: 999 }, (_, i) => memoId(MANY - 1 - i));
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

Sending a thousand takes from ten seconds to two minutes. Wait for something that shows the last step, as `untilShown` does here: `costOf` alone may take the wait for the server for the end. The page can stand still for a minute or more while it takes the changes in, which `longest` shows and `wait` doesn't. Without the 600 seconds, `untilShown` gives up after two minutes.

For memos deleted for good, delete each on the server in place of `sendMemos`, with `BUILD_HEADER` from [`app.ts`](../audit/scripts/app/app.ts): ``await other.request.delete(new URL(`/api/app/memos/${id}`, other.url()).href, { headers: { [BUILD_HEADER]: "a" } })``. See that each answer is `ok()`: it doesn't throw.

For a category with 1,000 memos, the large Meep has ten with 500 each: move more in with `sendMemos`, or measure 500 and say so.

## A slow connection

Keep the answers of the API back, and see whether the memos of the device wait for them:

```ts
import { CARD } from "./.agents/skills/audit/scripts/app/app.ts";
import { intercept } from "./.agents/skills/audit/scripts/app/failures.ts";
import { startOf } from "./.agents/skills/audit-performance/scripts/page/page-cost.ts";

await intercept(tab.context(), "**/api/app/**", async (route) => {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  await route.continue();
});
console.log(await startOf(tab, () => tab.reload(), CARD));
```

To slow the download itself, and to cut it, open the app through [a slow connection](../audit/running-the-app.md#a-slow-connection). This is the first sync, with the `url` and `seq` that `withApp` passes:

```ts
import { CARD, signIn } from "./.agents/skills/audit/scripts/app/app.ts";
import { untilStored } from "./.agents/skills/audit/scripts/app/contents.ts";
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
await untilStored(phone, seq);
log("all stored");
await shown;
await connection.stop();
```

## Images

```ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composer } from "./.agents/skills/audit/scripts/app/app.ts";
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

- `asked` also shows an image that is downloaded twice, and how many are on their way at once when you note when each `requestfinished` came.
- Count the object URLs that stay, before the page is opened: `addInitScript` that wraps `URL.createObjectURL` and `URL.revokeObjectURL` and keeps the number in `window`.

## Memory

```ts
import { memoryOf, untilQuiet } from "./.agents/skills/audit-performance/scripts/page/page-cost.ts";

for (let round = 0; round < 5; round++) {
  for (let i = 0; i < 10; i++) await openAndClose(tab); // the dialog, the viewer, the menu
  await untilQuiet(tab);
  console.log(await memoryOf(tab));
}
```

`memoryOf` collects the garbage first. The first rounds grow while caches fill; a leak grows by the same amount in each of the later ones. Nodes show it more clearly than megabytes.

## How a query is answered

SQLite says which index a query uses, without running it. Stop the server first, and fill the database as `withApp` does:

```ts
import { openD1 } from "./.agents/skills/audit/scripts/app/local-d1.ts";
import { fillD1 } from "./.agents/skills/audit-performance/scripts/fill-d1.ts";
import { MANY } from "./.agents/skills/audit-performance/scripts/large-data.ts";

fillD1(MANY, Date.now());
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

- `SEARCH … USING INDEX` reads only what matches. `SCAN` reads every row, and `USE TEMP B-TREE` sorts them in memory.
- Take the SQL from Drizzle, not from your head: `query.toSQL()`, printed in the [temporary test](../../project/audit/running-the-app.md#what-a-job-or-a-request-uses). A condition written a little differently may not match a partial index.
- Leave `ANALYZE` out: D1 has statistics only when the app makes them.

## What no screen uses

For the CSS that no screen uses, start `tab.coverage.startCSSCoverage({ resetOnNavigation: false })` before `goto`, go through every screen, dialog and theme, and compare the ranges that `stopCSSCoverage()` returns with the length of each file.
