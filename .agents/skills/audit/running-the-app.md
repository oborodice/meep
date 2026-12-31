# Running the app

How to run the built app and use it from a script in headless Chromium. The functions are in [`scripts/app/`](scripts/app/): [`app.ts`](scripts/app/app.ts) runs and uses the app, [`input.ts`](scripts/app/input.ts) acts like a hand or an IME, [`files.ts`](scripts/app/files.ts) gives it files, [`failures.ts`](scripts/app/failures.ts) makes things fail, [`slow-connection.ts`](scripts/app/slow-connection.ts) slows the connection and cuts it, [`contents.ts`](scripts/app/contents.ts) reads what a device and the server hold and fills a device, and [`daily-jobs.ts`](scripts/app/daily-jobs.ts) runs the daily jobs of a running server, for any day. [What a job or a request uses](#what-a-job-or-a-request-uses) needs no running app. A device is a browser context, and a tab is a page in it. Each device has its own cookie, storage, locks and Service Worker, as two phones would, and all of them share the server's memos. Run everything from the worktree's root, with the Node.js that `mise.toml` names and the headless Chromium that the [setup](../../../docs/CONTRIBUTING.md#development) installs.

## Build it

```console
$ node .claude/skills/audit/scripts/app/prepare.ts
```

- It migrates the local data and builds the app under the name `a` (`MEEP_BUILD_ID`). The name lets a script call the app's API, which refuses requests without it.
- Do it in a worktree without `.dev.vars`, such as one that `node .claude/skills/audit/scripts/worktrees.ts add --at HEAD <name>` makes, and `… worktrees.ts remove <path>` takes away at the end. The passphrase and token in that file win over the `local` that the scripts use.
- To start empty, stop the server and add `--empty`: it deletes the checkout's local data, `.cloudflare/state/`, for good. In a checkout that someone develops in, ask first.
- To make only the local D1 anew, as when an owner loses the database but not the images, stop the server, delete `.cloudflare/state/v3/d1/` and run `npm run db:migrate`. The memos in it are gone for good too.
- To try a new version, with or without a device that holds data from before it, follow [An old version](../audit-sync/trying-out.md#an-old-version).
- To try a proposal, change the files and run the command again (or use the dev server below). [Take the change back](common.md#taking-a-change-back) afterwards, and build once more. For looks alone, `tab.addStyleTag({ content })` on a device with `{ bypassCSP: true }` needs no build.

## Drive it with a script

Write a script in the worktree's root, named after the worktree's folder, such as `audit-sync-20261224-063015-1f9c03ab-try.ts`: no other agent on the machine has that name. Run it with `node`, stop it by its process ID when you must, and delete it at the end:

```ts
import * as app from "./.agents/skills/audit/scripts/app/app.ts";
// when you need them:
import * as failures from "./.agents/skills/audit/scripts/app/failures.ts";
import * as files from "./.agents/skills/audit/scripts/app/files.ts";
import * as input from "./.agents/skills/audit/scripts/app/input.ts";

const server = await app.startServer(4473); // a free port of your own
const browser = await app.startBrowser();
const device = await app.newDevice(browser);
const tab = await app.openTab(device, server.url);
await app.signIn(tab);

await app.write(tab, "牛乳を買う");
console.log(await app.shown(tab));
await tab.screenshot({ path: "<your folder>/added.png" });

await browser.close();
await server.stop();
```

- A worktree runs one built app at a time: Vite refuses a second, whatever its port. The server ends with the script, also when that fails or is stopped. After five minutes the script ends itself; `startServer(port, { minutes })` changes that. For another passphrase than `local`, pass `{ passphrase }`, and the same to `signIn(tab, passphrase)`.
- Of what the Worker logs, only `console.warn` and `console.error` are shown. To read the rest, start the server [by hand](#the-server-alone) and give the script its URL instead.
- `startServer(port, { dev: true })` runs the dev server, which needs no build and prints Svelte's warnings. It has no Service Worker and applies no `_headers`.
- `startBrowser` takes launch arguments of Chromium: `["--blink-settings=defaultFontSize=32"]` is a browser whose owner chose larger text, which also changes the `rem` in media queries; a style on `html` doesn't. The second argument takes Playwright's other options. The Chromium that the setup installs is only the headless shell: for a full Chromium or Chrome, give its `executablePath`, and for a window also `headless: false` (with `xvfb-run` on a machine without a screen).
- When that Chromium is missing and can't be installed, another version of the headless shell that is on the machine can stand in. In a folder of your own, make a link to that build's folder, named after the folder that the error asks for (`chromium_headless_shell-<number>`), and run every command with `PLAYWRIGHT_BROWSERS_PATH=<that folder>`, which works for the tests too. Name the version in your report.
- `newDevice` takes the options of Playwright's `newContext`. `newDevice(browser, app.PHONE)` is a phone: touch, and a screen 412px wide. For another size, pass `{ ...app.PHONE, viewport: { width: 320, height: 568 } }`.
- To read what is announced to screen readers, take `newWatchedDevice` from [`accessibility.ts`](../audit-accessibility/scripts/accessibility.ts) and `announced` from [`announcements.ts`](../audit-accessibility/scripts/announcements.ts), as [`audit-accessibility`](../audit-accessibility/SKILL.md#trying-things-out) shows.
- `openTab` prints the page's warnings, errors and exceptions. Name the tabs when there are several. Where you make requests fail, `openQuietTab(device, url)` prints only the page's exceptions.
- `goTo(tab, name)` goes to a screen through the menu, such as 「ゴミ箱」 or a category, `addCategory(tab, name)` makes one and lands on it, and `notices(tab)` returns the texts of the notices at the bottom of the screen. All three work at any width. `goTo` waits only for the screen's heading: when that screen is already open, it returns without waiting for anything to change.
- `await cardWithBody(tab, body)` is the card with exactly that text. `cardOf(tab, text)` finds one by the beginning of its first line, of which only 20 characters count. `trashButton(card)`, `restoreButton(card)` and `deleteForeverButton(card)` are a card's buttons.
- `cards(tab)` are the text fields of the cards, not the cards themselves, and `cards(card)` is the field of one card. Read a field with `inputValue()`; `innerText()` doesn't return what is written in it.
- `edit(tab, before, after)` changes the memo with exactly that text all at once, and leaves the card. To type as a person does, with the time before saving running, use `await input.typeAtEnd(app.cards(card), text)`: it stays in the card.
- `edit`, `cardWithBody` and `untilShown(tab, body)` wait 10 seconds for a memo that is still to arrive. To let `untilShown` wait longer, such as until the app gives up a request (`API_TIMEOUT_MS`), pass the milliseconds as the third argument.
- Find things by role and name, as the app's own tests do. The images in a card lie under a button: look for its name (`/を拡大表示$/`), not for `img`.
- `signOut(tab)` answers the question too. With something unsent or half-written, a second one follows, which is left to you. Once its 「削除してサインアウト」 shows, wait 500 ms before you press it: the app drops an earlier press as a double one (**Pressing twice**, below), and the sign-out seems to hang.
- `sendMemos(tab, memos)` puts memos on the server without the page, for a list of hundreds: `app.sendMemos(tab, Array.from({ length: 200 }, (_, i) => ({ body: "メモ" + i })))`. The page gets them with its next pull, and shows 50 more each time you scroll to the end. It may pull while they are still being sent: before you compare, wait until the device holds the last one (`contents.stored`), not until the first shows.
- `sendMemos` returns their IDs. Given the ID of a memo that exists, it changes only the fields that come with it: `[{ id, body: "直した" }]`. When the build isn't named `a`, give its name as the last argument.

These, in `files.ts`, take a list of paths or of drawn images:

- `attach(place, files)` picks files for the composer (`app.composer(tab)`) or a card, which has the field only while it is selected: click it first.
- `paste(field, files, text)` and `drop(field, files, text)` paste or drop them on a text field, the composer's or a card's.
- `await drawImage(tab, width, height, { color, type })` draws an image of that size, such as a very long strip.
- `await drawPhoto(tab, path, { width, height })` draws a JPEG, of 12 megapixels when no size is given, stores it at that path and returns the path. Unlike an image of one color, it takes about as long to make smaller as a photo.

In `contents.ts`, `stored(tab)` returns what the device holds, `onServer(tab)` what the server holds, `untilStored(tab, seq)` waits until the device has stored the changes up to that `seq`, and `putMemos(tab, memos, seq)` stores memos on the device as if it had received them.

These, in `failures.ts`, make something fail or slow:

- `intercept(device, url, handle)` hands each request to a function of yours, for what the others don't do, such as an answer whose body isn't JSON or a request that is lost: `(route) => route.abort()`.
- `answerWith(device, url, status, headers, body)` answers in place of the server, such as `500`. The body is `{}` when it is left out.
- `holdAnswers(device, url)` lets the server answer and keeps the answer back, to act in between: wait for `arrived`, act, then `await release()`.
- `holdFirstRequest(device, url)` keeps the first request from the server, in the same way. Later ones pass it, also the app's second try after it has given the first one up (`API_TIMEOUT_MS`). On `release()` the first one arrives, late. To try a page that has gone, leave with `tab.goto("about:blank")`: when a tab closes, the browser itself may send what either function holds, and the server gets it twice.
- `failWrites(tab)`: the device can't save. `failReads(tab)`: it can't read, now and after a reload.
- `blockLocalStorage(device)`: a browser that stores nothing for the site, from the next load on.
- `failUpdates(tab)`: changing to a new build fails, until a reload. It needs a device with its Service Worker.
- `slowDown(tab)` makes the page 20 times slower; on a busy machine, it still runs at full speed now and then.

`slowDown`, `intercept`, `answerWith`, `failWrites` and `failReads` return a function that ends it; after `failReads`, reload as well. Check that a failure really came about before its result counts, such as by the notice that nothing could be saved, or by the memo missing on the server: a function that does nothing makes the app look fine.

What a script easily gets wrong:

- **Reloading after typing**: a card is saved shortly after the last key (`SAVE_DELAY_MS`), and what a reload cuts off is kept aside (`keepUnsaved`) and back afterwards, like what was typed in the composer. Wait longer than 500 ms before you read the saved memo on the device or the server: the row itself gets the text only when it is saved. A reload or a crash right after the last key can still, rarely, lose the last letter, when the app is just storing something else. A crash can lose all since the last save, when an image is being saved or another text for that memo has just arrived. Wait 2 seconds after opening before you type, and repeat such a try before you call it a bug. A card that was emptied and still selected shows empty after the reload, and goes with the first receipt from the server. A write waits while received memos are being stored: on a new device, wait with `untilStored` first.
- **Removing an image from a card**: it is only hidden while undoing is offered (`UNDO_OFFER_MS`, longer while the notice is held), and saved after that, or when the page is hidden. On closing or reloading, the removal is only noted, and saved once the reopened app has received the server's changes. A memo that would become empty keeps it until the card is left.
- **Going offline**: `device.setOffline(true)` holds for every tab. Call `app.reloadWithServiceWorker(tab)` once before it: right after signing in, the Service Worker may still be downloading the app's files. That is a case of its own to try: the app's own files can then be missing as well, such as once a new version is out.
- **Clicking**: `click()` presses and lets go at once, so it never shows a click that is lost because something moved in between. `input.pressSlowly(target)` does.
- **Pressing in the header with the page scrolled**: Playwright's `click`, `tap` and `hover` scroll the page first, by hundreds of pixels, since the header is `sticky`. Where the place in the list matters, press the point instead: `tab.touchscreen.tap(x, y)` or `tab.mouse.click(x, y)`, from `boundingBox()`.
- **Pressing twice**: a second `click()` follows the button to its new place. `input.pressTwice(target, gap)` presses, or taps on a phone, the same point of the screen, and returns what lay there before the second press (`found`) and the time from one touch to the next (`gap`), which can be some milliseconds longer than you asked for. It waits by the page's clock, so it never returns while `tab.clock.pauseAt` holds that. That `found` is another button doesn't mean that the button was pressed: the app ignores such a second press for 500 ms, or for 200 ms between the buttons of one `data-press-series` (`src/lib/stray-press.ts`), so look at what happened. For the same reason, wait 500 ms between clicks of your script that hit different things at the same place. Judge the 200 ms by the `gap` that it returns; the 500 ms count from letting go of the first press, some milliseconds later.
- **Holding a key**: `input.holdKey(tab, key, repeats)` sends the key repeats that a second `press` doesn't. The browser presses a button on each repeat of Enter, but the app drops them, except in a memo's text (a `textarea`) where Enter was pressed to break a line (`src/lib/held-enter.ts`). Space presses only when it is let go.
- **Going on after `fill` or `typeAtEnd`**: the focus stays in the card. What arrives from elsewhere within the time before saving, or during a conversion, doesn't show there. Blur the field first, unless that is what you try.
- **Memos and categories of an earlier script**: they stay on the server, and memos made with a clock in the future stay on top. Start empty, or find memos by their text and give categories names that no earlier run used: with two of the same name, `goTo` fails ("strict mode violation").
- **Wrong passphrases**: after five failures, sign-in is refused for 15 minutes, also for scripts that run later, since the server keeps the count. Try them last, then start empty.
- **An image that fails**: a device that has shown an image has stored it, and shows it again whatever the server answers. Make it fail on a new device, before signing in.
- **A phone's keyboard**: a lower screen isn't one. The keyboard lies over the page, and what it hides there goes under "For a person".
- **An upload that the Worker refuses without reading it** (signed out, another build): now and then the local server answers 500 in its place and prints `fetch failed`. Send it again before you report a 500.
- **A file missing from the build**: the server answers 200 with `index.html`. To make a download fail, abort its request with `device.route`, on a device made with `{ serviceWorkers: "block" }`: otherwise the Service Worker may answer from its cache, and nothing fails.
- **A button with `aria-disabled`**: `click()` waits for it until the time is up. Press it with `click({ force: true })`.

### A slow connection

`connectSlowly`, in [`slow-connection.ts`](scripts/app/slow-connection.ts), puts a slow line in front of the server, which can also be cut. The browser's own slow network doesn't reach what the Service Worker loads. With the server and the browser of the script above, open the line's `url` in place of the server's:

```ts
import { connectSlowly } from "./.agents/skills/audit/scripts/app/slow-connection.ts";

const connection = await connectSlowly(server.url); // 1.6 Mbit/s; another speed comes second
const slowTab = await app.openTab(await app.newDevice(browser), connection.url);
await app.signIn(slowTab);
await app.reloadWithServiceWorker(slowTab); // until then, it downloads the app's files

const failed = slowTab.waitForEvent("requestfailed");
const cut = connection.cutAfter(20);
await app.sync(slowTab);
await cut;
console.log("cut:", (await failed).url());
await connection.stop();
```

- Use a device of its own. One that has used the server's address brings only its cookie, which holds for every port: here it shows the sign-in screen, without its memos or Service Worker.
- The answers share the line, compressed with gzip, which gives about the size that Cloudflare's compression does. What the page sends isn't slowed, and no delay is added to a request: Lighthouse's slow 4G, which the speed is from, also has 150 ms for each round trip.
- `cutAfter(bytes)` lets that many more bytes through, compressed and of all answers together, then breaks every connection once. It returns when that has happened: never, if fewer bytes come. The next requests go through again.
- The files that the Service Worker downloads after the first visit count too. Look which request failed, as above, before you say what a cut did.

### Typing through an IME

`fill` and `keyboard.type` never start a conversion. Japanese given to `keyboard.type`, or to `typeAtEnd`, arrives like the commit of one, letter by letter; only Latin letters arrive as keys. These, in `input.ts`, start one, in the field that has the focus:

- `compose(tab, "にほん")` shows the text as being converted. Call it again as the text changes; `""` cancels, as Esc does.
- `commit(tab, "日本")` ends the conversion with that text.
- `imeKey(tab, "Enter")` presses a key that belongs to the IME (`keyCode` 229). The app must do nothing else with it.

Browsers send the Enter that ends a conversion at different moments, so try both orders:

- **Chrome**: during the conversion (`isComposing` is true): `compose`, `imeKey`, `commit`.
- **Safari**: after it has ended (`isComposing` is false): `compose`, `commit`, `imeKey`.

This shows how the app takes the events, not how a real keyboard sends them. When an item depends on that, list a conversion on an iPhone, an Android phone and a Mac under "For a person".

## What a job or a request uses

[`scripts/usage.ts`](scripts/usage.ts) wraps the Worker's D1 and R2 and counts what counts towards Cloudflare's limits. Write a temporary test, such as `worker/audit-<viewpoint>.integration.test.ts`:

```ts
import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { it } from "vitest";
import { DAY_MS } from "#shared/time";
import { countUsage } from "../.agents/skills/audit/scripts/usage.ts";
import worker from "./index";

it("tries it", async () => {
  const insert = env.DB.prepare(
    "INSERT INTO memos (id, body, created_at, updated_at, trashed_at, seq) VALUES (?1, 'a', 1, 1, 1, ?2)",
  );
  const memos = Array.from({ length: 1000 }, (_, i) => insert.bind(crypto.randomUUID(), i + 1));
  await env.DB.batch(memos);
  await env.DB.exec("UPDATE counters SET value = 1000");

  const jobs = countUsage(env);
  const tomorrow = createScheduledController({ scheduledTime: Date.now() + DAY_MS });
  await worker.scheduled(tomorrow, jobs.env);
  console.log("jobs", jobs.usage);

  const list = countUsage(env);
  const headers = { authorization: `Bearer ${env.API_TOKEN}` };
  await worker.fetch(new Request("https://meep.test/api/v1/memos", { headers }), list.env);
  console.log("list", list.usage);
});
```

Run it with `npx vitest run --project worker --reporter=default worker/audit-<viewpoint>.integration.test.ts`, and delete it at the end. When an agent runs Vitest without naming the reporter, it hides what a passing test prints.

- `queries` counts a batch as one, `statements` each statement in it. Look on Cloudflare's page which of the two a limit means.
- The rows are those that the local D1 reports. `uncounted` lists the statements whose rows it couldn't count.
- Time and memory on this machine say nothing about Cloudflare's. For CPU time, count what grows with the data and list the measurement for a person. `audit-performance` measures it on this machine, to compare requests with each other.
- The names in `r2` are the Worker's calls. Cloudflare's pricing page says which class each one belongs to.

## The server alone

For `curl`, or to look around:

```console
$ PASSPHRASE=local API_TOKEN=local CLOUDFLARE_CF_FETCH_ENABLED=false node node_modules/.bin/vite preview --port <free port> --strictPort
```

- `CLOUDFLARE_CF_FETCH_ENABLED=false` keeps the server from asking Cloudflare for data that the app doesn't use. Without a network, that prints an error which stops nothing.
- With `--strictPort`, a taken port stops your server instead of moving it to another one.
- Started with `node` like this, it stops when you kill its process; killing `npx` or `npm run` leaves the server behind it running. Check at the end that the port no longer answers.

The app's API (`/api/app`) also wants the name of the build. This signs in and keeps the cookie, which the next requests send with `-b <your folder>/cookies`:

```console
$ curl -i -c <your folder>/cookies -H "X-Meep-Build: a" --json '{"passphrase":"local"}' http://localhost:<port>/api/app/auth/sign-in
```
