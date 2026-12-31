# Trying out failures in the whole app

[running-the-app.md](../audit/running-the-app.md) says how to build the app and drive it with a script. [`scripts/sync-failures.ts`](scripts/sync-failures.ts) adds failures to the shared ones, and the shared [`contents.ts`](../audit/scripts/app/contents.ts) reads what a device and the server hold. This script loses the answer to a new memo and lets another device change the memo before it is sent again:

```ts
import * as app from "./.agents/skills/audit/scripts/app/app.ts";
import { onServer, stored } from "./.agents/skills/audit/scripts/app/contents.ts";
import * as syncFailures from "./.agents/skills/audit-sync/scripts/sync-failures.ts";

const server = await app.startServer(4473); // a free port of your own
const browser = await app.startBrowser();
const [phone, laptop] = [await app.newDevice(browser), await app.newDevice(browser)];
const phoneTab = await app.openTab(phone, server.url, "phone");
const laptopTab = await app.openTab(laptop, server.url, "laptop");
await app.signIn(phoneTab);
await app.signIn(laptopTab);

const restore = await syncFailures.loseAnswers(phone, "**/api/app/memos/*");
await app.write(phoneTab, "from the phone");
await phoneTab.waitForTimeout(1000);
await app.sync(laptopTab);
await app.edit(laptopTab, "from the phone", "changed on the laptop");
await laptopTab.waitForTimeout(1000);
await restore();
await app.sync(phoneTab);
await phoneTab.waitForTimeout(1000);

console.log(await app.shown(phoneTab), await app.shown(laptopTab));
console.log((await stored(phoneTab))?.outbox, (await onServer(laptopTab)).memos);
await browser.close();
await server.stop();
```

Look at all three places: what the tab shows, what the device has stored, and what the server has.

The functions are in `sync-failures.ts`; those that begin with `failures.` are in the [shared `failures.ts`](../audit/running-the-app.md#drive-it-with-a-script).

| What goes wrong                               | How                                                                                                                                                                                |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Offline                                       | `device.setOffline(true)`; first `app.reloadWithServiceWorker(tab)`                                                                                                                |
| The request lost                              | `loseRequests(device, url)`, with a pattern such as `**/api/app/memos/*`                                                                                                           |
| The answer lost, so sent twice                | `loseAnswers(device, url)`                                                                                                                                                         |
| A request that arrives late                   | `failures.holdFirstRequest(device, url)`                                                                                                                                           |
| An answer that is late, to act in between     | `failures.holdAnswers(device, url)`                                                                                                                                                |
| One request never answered, later ones work   | `device.route(url, () => {}, { times: 1 })`                                                                                                                                        |
| The connection cut halfway through an answer  | `connection.cutAfter(bytes)`, on [a slow connection](../audit/running-the-app.md#a-slow-connection)                                                                                |
| An error answer                               | `failures.answerWith(device, url, 500)`                                                                                                                                            |
| Left, reloaded or closed halfway              | `tab.goto("about:blank")`, `tab.reload()`, `tab.close()`, `tab.close({ runBeforeUnload: true })`                                                                                   |
| Crashed, or dropped by the browser            | `crash(tab)`: the page gets no last events                                                                                                                                         |
| Frozen, holding its locks                     | `suspend(tab)`, as described below                                                                                                                                                 |
| In the background                             | `setVisibility(tab, "hidden")`                                                                                                                                                     |
| Another window in front, then this one again  | `tab.evaluate(() => void dispatchEvent(new Event("focus")))`: the tab was visible all along                                                                                        |
| Sent by the browser after the last tab closed | `wakeServiceWorker(device, server.url)`                                                                                                                                            |
| Storage full                                  | `failures.failWrites(tab)`. The browser's own quota setting (`Storage.overrideQuotaForOrigin`) doesn't stop small writes to IndexedDB                                              |
| Reading fails                                 | `failures.failReads(tab)`                                                                                                                                                          |
| Storage cleared                               | `clearStorage(tab, "all")`, or one kind: `"indexeddb"`, `"local_storage"`, `"cookies"`, `"cache_storage"`, `"service_workers"`. With the app closed, from a tab on `/licenses.txt` |
| Hours or days pass                            | `tab.clock.install()` before the page loads, then `tab.clock.fastForward(ms)`: every tab of the device, not the server. For one tab's timer, shorten it there with `addInitScript` |

`suspend(tab)` stops the tab's process until you call what it returns. A browser hides a tab before it freezes it: `setVisibility(tab, "hidden")` first gives that order. While it stands still:

- Calls to the tab or its device wait, `clock.fastForward` in another tab too. Go offline or set routes before it.
- The device's Service Worker can stand still too, and then every request of its other tabs waits. For a frozen tab next to a working one, use a device with `serviceWorkers: "block"`.

With `runBeforeUnload`, wait for the tab's `close` event, since the call returns before the tab is gone.

In the headless shell, the app logs `Background Sync is disabled` when a tab goes to the background or offline, opens offline, or can't send: that comes from the shell, not from the app.

## Leaving while typing

[`scripts/leave-while-typing.ts`](scripts/leave-while-typing.ts) types in the composer, a card and a category's name, leaves right after the last key in each of the ways above, and prints how many letters were lost each time:

```console
$ node .claude/skills/audit-sync/scripts/leave-while-typing.ts <port> [<browser>]
```

The ways differ in what is still saved, and so do browsers and runs. Run it in the headless shell and in a full Chromium, with [its path](../audit/running-the-app.md#drive-it-with-a-script) as `<browser>`, before you say how often something is lost; 15 runs that lose nothing don't prove that nothing can be. It types only a few letters: to see how much can go at most, type longer without a pause in a script of your own. Try what else the page saves as it goes too (search `src/` for `pagehide`).

## An old version

Two builds of the same code show how the change of version itself goes. Open the tabs on one build, stop the server, build again under another name and start the server on the same port. The tabs are now the old version, and `app.update(tab)` moves one to the new version. Here `server` is declared with `let`:

```ts
import { build } from "./.agents/skills/audit/scripts/app/prepare.ts";

await server.stop();
build("b");
server = await app.startServer(4473);
```

`onServer` and `sendMemos` then need the new name, as in `onServer(tab, "b")`.

For what a released version leaves on a device, put that version in place of the first build:

1. Stop the server, and run `node .claude/skills/audit-sync/scripts/build-release.ts <tag>`. It builds the release with its own packages, under the name `a`, and leaves your checkout and your scripts as they are.
2. In your script, start the server, open the tabs and act.
3. Go on as above: stop the server, build `b`, start it again and update the tabs.

- Releases up to v0.2.0 receive through `/api/app/memos?since=` and `/api/app/categories?since=`, not `/api/app/changes`. Name those addresses in patterns for failures. `onServer` can't read such a server: call it after step 3.
- Where an old version can't be built, such as without the tags or a network, read the code at the tag instead (`git show <tag>:<file>`), and say in the report that it wasn't tried.
- For a new shape of the storage that the code can't read next to the old one, raise `DB_VERSION` in `shared/db/schema.ts` before building `b`, and put it back afterwards.

## Operations at random

[`scripts/random-operations.ts`](scripts/random-operations.ts) does the run that E3 asks for, in about a minute and a half, and prints where the devices, their tabs and the server differ at the end:

```console
$ node .claude/skills/audit-sync/scripts/random-operations.ts <port> <seed>
```

It starts from an [empty database](../audit/running-the-app.md#build-it) and a new build each time, so stop your server first. The seed decides the operations and what they are done to, but not how long the browser takes for each. Each line names the tab, the operation and the memo it touched, as `1.0 edit #6`. During `suspend`, the device's other tab may stand still too.

When a run ends with a difference, find out whether the app or the script made it:

1. Repeat the seed, then run it with `--without <operation>` for an operation that came near the memo in the lines. A difference that goes away points at that operation.
2. Do what that operation does on a page without the app, such as `/licenses.txt`. When the browser itself loses something there, the script made the difference.
3. Otherwise make that order of events happen in a script of your own.
