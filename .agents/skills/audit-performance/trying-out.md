# Measuring what the scripts don't

First read `.agents/project/audit-performance/trying-out.md` in the root of the project, if it exists: it has the examples for that project's app, to change for each item.

Write a script as [Drive it with a script](../audit/running-the-app.md#drive-it-with-a-script) says, with the local data filled first. These functions measure:

- `observe(device)`, in [`page-cost.ts`](scripts/page/page-cost.ts), collects the times from the next load on. Call it on a new device before you open the page, and before `costOf` and `startOf`.
- `slowDownToPhone(tab)`, in [`phone-speed.ts`](scripts/page/phone-speed.ts), slows the page's CPU to a phone's speed, by the same factor for the whole script. `fixSlowdown(times)` sets the factor before.
- `costOf(tab, act)` waits until the page is quiet, acts, waits until it is quiet again, and returns the times and counts: `wait`, `longest` (the longest stop), `busy` (the work in all), `layouts` and `elements`. It says nothing about actions that go on by themselves, such as an animation.
- `startOf(tab, open, selector)` opens the page with `open` and returns how long it took until `selector` showed (`shown`), until the largest thing was painted (`paint`) and until the page was free (`free`), the longest stop and the `shift`.
- `await tab.keyboard.press("a")` returns only once the page has taken the letter, so that letters sent one after another fall between the stops and seem to wait less than they would. To type while the page is busy, send them without awaiting each.
- Do it five times and take the median, with few entries as well. Do it once before the first measurement: the first time, code is still being compiled.

## Where the time goes

A profile of the page shows the functions that took the most time. Start the `Profiler` of the developer tools (`devtoolsOf(tab)` in the shared `app.ts`) before `costOf`, stop it after, and give the profile to `cpuTimeOf(profile, Infinity)` of [`worker-profile.ts`](scripts/server/worker-profile.ts): it returns the time in all and that of each function.

- `(program)` is the browser's own work: layout, style and painting. A layout that a script forces, by asking for a size after a change, counts for the function that asked, or for a line such as `get offsetHeight`.
- The names in a build are short, but the place in the file leads to them. To see the real names, build without making the code smaller, in Vite with `--minify false`. Don't measure [memory](#memory) on that build: the minifier can move a function into another scope, and a leak that comes from this shows only in the real one.

## The font

An app that shows Japanese and whose list of fonts names no Japanese one leaves the choice to the system. On Linux, Chromium then searches one again and again, and laying out text can take three to five times as long as with a font it is told, even where Japanese fonts are installed. A finding about layout would be about this machine.

`fc-list :lang=ja family` prints the Japanese fonts of the machine. When it prints none, install one, or say in the report that the text is drawn as boxes. Measure using the app as it is and once more with one of these fonts named. To name it, add this to each device before the page is opened:

```ts
await device.addInitScript(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('* { font-family: "IPAGothic" !important }');
  document.adoptedStyleSheets = [sheet]; // an app's CSP may block a <style>
});
```

When the second run is much faster, leave the font named for all measurements, and say so beside the numbers.

## Many changes at once

Take the device offline, put many changes on the server from another one, then let the first get them all at once, inside `costOf`. Change the oldest entries and, at the end, the newest, which the screen shows. Wait for something that shows the last step: `costOf` alone may take the wait for the server for the end. The page can stand still for a minute or more while it takes the changes in, which `longest` shows and `wait` doesn't.

## A slow connection

Keep the answers of the API back with `intercept`, such as for 5 seconds each, and see with `startOf` whether the entries of the device wait for them.

To slow the download itself, and to cut it, open the app through [a slow connection](../audit/running-the-app.md#a-slow-connection). For the first sync, note when the first entry shows, when all are stored, and each request for entries: one that asks from the beginning again after a cut starts all over.

## Images

Attach the most images that an entry takes, inside `costOf`. Draw them with `drawPhoto` in another tab, whose CPU isn't slowed.

- Note each request for an image: this also shows one that is downloaded twice, and how many are on their way at once when you note when each `requestfinished` came.
- Count the object URLs that stay, before the page is opened: `addInitScript` that wraps `URL.createObjectURL` and `URL.revokeObjectURL` and keeps the number in `window`.

## Memory

Open and close each dialog, viewer and menu ten times, wait with `untilQuiet(tab)`, and read `memoryOf(tab)`, both in `page-cost.ts`. Do five such rounds.

`memoryOf` collects the garbage first. The first rounds grow while caches fill; a leak grows by the same amount in each of the later ones. Nodes show it more clearly than megabytes.

`idle.ts` goes through the same screens in each round, so it doesn't show what each new entry leaves behind. For that, add an entry and delete it again, ten times in each round, and end each round on the screen where it began. Few entries are enough for all of this: what is forgotten grows with what was done.

One growth isn't the app's: Chromium's undo history keeps about 2 nodes for each line of text that was written in a field, up to 1,000 steps.

To find what holds the nodes, print `growthBetween(before, after)`, with what `takeHeap(tab)` gives before some of the rounds and after them, both in [`heap-growth.ts`](scripts/page/heap-growth.ts). Do a round before the first one, or what fills once counts as growth. It prints the size, the kinds that grew most, and then what holds the new things, first the elements that aren't on the page.

- The last names on a way say what holds the thing, such as a variable of the app; where the way begins doesn't matter. One that holds as many things as the rounds left behind leaks, and one that holds a few keeps only the last screen or entry.
- `DevTools console` on a way means that only Playwright or the developer tools hold what follows, and `blink::UndoStack` is the undo history: neither is the app's.
- The names of variables are those of the build. Where they are too short to find, search the code for a holder of that kind, such as a `Map` of such elements, or build without minifying and look whether the same holder shows there.
- Among the things of other kinds are also those that the app rightly keeps, such as the data of the entries added. Ways with up to ten things show in an idle tab too. What leaks can stand further down: when the output ends with `and … more ways`, give the number of ways to print as a third argument.
- Numbers and arrays aren't among the kinds. When the megabytes grow by the same amount in each round and nothing is listed, look in the code for the array or map that holds them.

## A hidden tab

No tab that Playwright opens is ever hidden, neither in the headless shell nor in a full Chromium with a window, also behind another tab. So tell the page that it is, with the functions in [`hidden-tab.ts`](scripts/page/hidden-tab.ts):

- `const during = await watchActivity(device)` comes before the page is opened. `await during(ms)` waits that long, and returns how often each request was sent and each timer ran meanwhile, such as `setInterval 5000`, in all tabs of the device.
- `setVisibility(tab, "hidden")` tells the tab that it is hidden, and `"visible"` that it is seen again. With several tabs, tell each.

Compare `during` for the same time before and after, longer than the longest interval at which the code repeats something. Try it also with something unsent, with a server that fails, and hidden while something is being loaded.

This shows what the app itself stops. What the browser does to a hidden tab, such as stopping animations and `requestAnimationFrame` and slowing timers, doesn't happen here. `watchActivity` counts neither animations nor `requestAnimationFrame`: for those, read the code.

## How a query is answered

SQLite, and D1 with it, says which index a query uses, without running it: `EXPLAIN QUERY PLAN <query>`. Stop the server first, and ask the filled local database, which `openD1` of [`local-d1.ts`](../audit/scripts/app/local-d1.ts) opens.

- `SEARCH … USING INDEX` reads only what matches. `SCAN` reads every row, and `USE TEMP B-TREE` sorts them in memory.
- Take the SQL from what builds it, such as Drizzle, not from your head: `query.toSQL()`, printed in the [temporary test](../audit/running-the-app.md#what-a-job-or-a-request-uses). A condition written a little differently may not match a partial index.
- Leave `ANALYZE` out: D1 has statistics only when the app makes them.

## What no screen uses

For the CSS that no screen uses, start `tab.coverage.startCSSCoverage({ resetOnNavigation: false })` before `goto`, go through every screen, dialog and theme, and compare the ranges that `stopCSSCoverage()` returns with the length of each file.
