# Running the app: Meep

What holds here beyond [Running the app](../../skills/audit/running-the-app.md), by its headings. Read both: that page says how to write a script, how to make things fail and what a script easily gets wrong in any app.

The functions for Meep alone are in [`scripts/`](scripts/): [`app.ts`](scripts/app.ts) runs and uses the app, and [`contents.ts`](scripts/contents.ts) reads what a device and the server hold and fills a device.

- **Take `startBrowser`, `newDevice`, `openTab` and `PHONE` from Meep's `app.ts`**, which has its own: its devices are in Japanese and in Tokyo's time.
- **Where a function of a skill makes the device**, such as `newWatchedDevice`, pass it `app.IN_JAPAN`. Without it, the device has the language and the time zone of the machine, and nothing says so.
- **Take `failures.ts`, `files.ts` and `input.ts` from the skill** in a script of your own. Those in Meep's `scripts/` hold only what the scripts there and `audit-sync` use, which import nothing of the other skills.
- The skill's [`daily-jobs.ts`](../../skills/audit/scripts/app/daily-jobs.ts) runs the daily jobs of a running server, for any day.
- [What a job or a request uses](#what-a-job-or-a-request-uses) needs no running app.
- When the app changes a name or an address that Meep's `scripts/` use, `node .agents/project/audit/scripts/check-tools.ts <free port>` says which. CI runs it.

The Node.js is the one that `mise.toml` names, and the [setup](../../../docs/CONTRIBUTING.md#development) installs the headless Chromium, which is only the headless shell.

## Build it

```sh
node .agents/project/audit/scripts/prepare.ts
```

- It migrates the local data and builds the app under the name `a` (`MEEP_BUILD_ID`). The name lets a script call the app's API, which refuses requests without it.
- The file with secrets is `.dev.vars`. The passphrase and token in it win over the `local` that the scripts use.
- To start empty, stop the server and add `--empty`, which deletes the local data, `.cloudflare/state/`, for good.
- To make only the local D1 anew, as when an owner loses the database but not the images, stop the server, delete `.cloudflare/state/v3/d1/` and run `npm run db:migrate`. The memos in it are gone for good too.
- To try a new version, with or without a device that holds data from before it, follow [An old version](../../skills/audit-sync/trying-out.md#an-old-version).

## Drive it with a script

A script such as `audit-bugs-20261224-063015-1f9c03ab-try.ts`:

```ts
import * as app from "./.agents/project/audit/scripts/app.ts";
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
- `goTo(tab, name)` goes to a screen through the menu, such as 「ゴミ箱」 or a category, `addCategory(tab, name)` makes one and lands on it, and `notices(tab)` returns the texts of the notices at the bottom of the screen. All three work at any width. `goTo` waits only for the screen's heading: when that screen is already open, it returns without waiting for anything to change.
- `await cardWithBody(tab, body)` is the card with exactly that text. `cardOf(tab, text)` finds one by the beginning of its first line, of which only 20 characters count. `trashButton(card)`, `restoreButton(card)` and `deleteForeverButton(card)` are a card's buttons.
- `shown(tab)` returns only the cards that are drawn: 20 at first, and more on scrolling. So its length may stay the same when a memo is added to a longer list: look for the memo's text.
- `cards(tab)` are the text fields of the cards, not the cards themselves, and `cards(card)` is the field of one card. Read a field with `inputValue()`; `innerText()` doesn't return what is written in it.
- `edit(tab, before, after)` changes the memo with exactly that text all at once, and leaves the card. To type as a person does, with the time before saving running, use `await input.typeAtEnd(app.cards(card), text)`: it stays in the card.
- `edit`, `cardWithBody` and `untilShown(tab, body)` wait 10 seconds for a memo that is still to arrive. To let `untilShown` wait longer, such as until the app gives up a request (`API_TIMEOUT_MS`), pass the milliseconds as the third argument.
- The images in a card lie under a button: look for its name (`/を拡大表示$/`), not for `img`.
- `signOut(tab)` answers the question too. With something unsent or half-written, a second one follows, which is left to you. Once its 「削除してサインアウト」 shows, wait 500 ms before you press it: the app drops an earlier press as a double one (**Pressing twice**, below), and the sign-out seems to hang.
- `sendMemos(tab, memos)` puts memos on the server without the page, for a list of hundreds: `app.sendMemos(tab, Array.from({ length: 200 }, (_, i) => ({ body: "メモ" + i })))`. The page gets them with its next pull, and shows more each time you scroll to the end. It may pull while they are still being sent: before you compare, wait until the device holds the last one (`contents.stored`), not until the first shows.
- `sendMemos` returns their IDs. Given the ID of a memo that exists, it changes only the fields that come with it: `[{ id, body: "直した" }]`. When the build isn't named `a`, give its name as the last argument.
- `attach`, `paste` and `drop` take the composer (`app.composer(tab)`, its text field for the last two) or a card. A card has its file field only while it is selected: click it first.

In `contents.ts`, `stored(tab)` returns what the device holds, `onServer(tab)` what the server holds, `untilStored(tab, seq)` waits until the device has stored the changes up to that `seq`, and `putMemos(tab, memos, seq)` stores memos on the device as if it had received them.

That a failure came about shows in the notice that nothing could be saved, or in the memo missing on the server. The app gives a request up after `API_TIMEOUT_MS`.

What a script easily gets wrong here:

- **Reloading after typing**: a card is saved shortly after the last key (`SAVE_DELAY_MS`), and what a reload cuts off is kept aside (`keepUnsaved`) and back afterwards, like what was typed in the composer. Wait longer than 500 ms before you read the saved memo on the device or the server: the row itself gets the text only when it is saved.
  - A reload or a crash right after the last key can still, rarely, lose the last letter, when the app is just storing something else. A crash can lose all since the last save, when an image is being saved or another text for that memo has just arrived. Wait 2 seconds after opening before you type, and repeat such a try before you call it a bug.
  - A card that was emptied and still selected shows empty after the reload, and goes with the first receipt from the server.
  - A write waits while received memos are being stored: on a new device, wait with `untilStored` first.
- **Removing an image from a card**: it is only hidden while undoing is offered (`UNDO_OFFER_MS`, longer while the notice is held), and saved after that, or when the page is hidden. On closing or reloading, the removal is only noted, and saved once the reopened app has received the server's changes. A memo that would become empty keeps it until the card is left.
- **Going offline**: call `app.reloadWithServiceWorker(tab)` once before it: right after signing in, the Service Worker may still be downloading the app's files.
- **Pressing twice**: the app ignores a second press on another button for 500 ms, or for 200 ms between the buttons of one `data-press-series` (`src/lib/stray-press.ts`). For the same reason, wait 500 ms between clicks of your script that hit different things at the same place. Judge the 200 ms by the `gap` that `pressTwice` returns; the 500 ms count from letting go of the first press, some milliseconds later.
- **Holding a key**: the app drops the repeats of Enter on a button, except in a memo's text (a `textarea`) where Enter was pressed to break a line (`src/lib/held-enter.ts`).
- **Going on after `fill` or `typeAtEnd`**: the focus stays in the card. What arrives from elsewhere within the time before saving, or during a conversion, doesn't show there. Blur the field first, unless that is what you try.
- **Memos and categories of an earlier script**: memos made with a clock in the future stay on top: find memos by their text. With two categories of the same name, `goTo` fails ("strict mode violation").
- **Wrong passphrases**: after five failures, sign-in is refused for 15 minutes, also for scripts that run later, since the server keeps the count. Try them last, then start empty.
- **An image that fails**: a device that has shown an image has stored it, and shows it again whatever the server answers. Make it fail on a new device, before signing in.
- **An upload that the Worker refuses without reading it** (signed out, another build): now and then the local server answers 500 in its place and prints `fetch failed`. Send it again before you report a 500.
- **A file missing from the build**: the server answers 200 with `index.html`, so taking a file away makes no download fail.

### A slow connection

With the server and the browser of the script above:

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

A device that has used the server's address shows the sign-in screen here, without its memos or Service Worker.

## What a job or a request uses

Write a temporary test, such as `worker/audit-<viewpoint>.integration.test.ts`:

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

Run it with `npx vitest run --project worker --reporter=default worker/audit-<viewpoint>.integration.test.ts`, and delete it at the end.

## The server alone

```sh
PASSPHRASE=local API_TOKEN=local CLOUDFLARE_CF_FETCH_ENABLED=false node node_modules/.bin/vite preview --port <free port> --strictPort
```

`CLOUDFLARE_CF_FETCH_ENABLED=false` keeps the server from asking Cloudflare for data that the app doesn't use. Without a network, that prints an error which stops nothing.

The app's API (`/api/app`) also wants the name of the build. This signs in and keeps the cookie, which the next requests send with `-b <your folder>/cookies`:

```sh
curl -i -c <your folder>/cookies -H "X-Meep-Build: a" --json '{"passphrase":"local"}' http://localhost:<port>/api/app/auth/sign-in
```
