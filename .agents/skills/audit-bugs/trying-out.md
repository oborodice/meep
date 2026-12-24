# Trying out typing, timing and size in the whole app

[running-the-app.md](../audit/running-the-app.md) says how to build the app and drive it with a script. [`scripts/inspect.ts`](scripts/inspect.ts) adds a look at what the screen doesn't show. The examples below go before the last two lines of this script, `audit-bugs-try.ts` in the worktree's root:

```ts
import * as app from "./.agents/skills/audit/scripts/app.ts";
import * as failures from "./.agents/skills/audit/scripts/failures.ts";
import * as files from "./.agents/skills/audit/scripts/files.ts";
import * as input from "./.agents/skills/audit/scripts/input.ts";
import * as inspect from "./.agents/skills/audit-bugs/scripts/inspect.ts";

const server = await app.startServer(4473); // a free port of your own
const browser = await app.startBrowser();
const device = await app.newDevice(browser);
const tab = await app.openTab(device, server.url);
await app.signIn(tab);

const composer = tab.getByLabel("メモを入力");
const add = tab.getByRole("button", { name: "追加", exact: true });
await app.write(tab, "最初のメモ");
console.log(await app.shown(tab));

await browser.close();
await server.stop();
```

- `app.cards(tab)` are the text fields of the cards. Read one with `inputValue()`; `innerText()` gives a copy that lies under the field.
- `await tab.reload()` shows what the device kept. `await inspect.readApi(tab)` is what the Worker got, read through `/api/v1`. Give it a path for another request, such as `"memos?category=<id>"`.
- `await inspect.countLeftovers(tab)` counts the listeners and elements that are still there after collecting garbage.
- For Svelte's warnings (B42), use the dev server.

## Typing through an IME

[Typing through an IME](../audit/running-the-app.md#typing-through-an-ime) explains the functions and the two orders. In the field for a category's name:

```ts
await tab.getByRole("button", { name: "カテゴリを追加" }).click();
const name = tab.getByLabel("カテゴリの名前");

// Chrome's order
await input.compose(tab, "にほん");
await input.imeKey(tab, "Enter");
await input.commit(tab, "日本");
console.log(await name.inputValue());

// Safari's order
await input.compose(tab, "ご");
await input.commit(tab, "語");
await input.imeKey(tab, "Enter");
console.log(await name.inputValue());

// An Enter of the person's own
await tab.keyboard.press("Enter");
console.log(await name.count(), tab.url());
```

It prints `日本`, `日本語`, then `0` and the new category's address.

Where the steps of undo matter (B7), type with `tab.keyboard`: `document.execCommand("insertText")` sends no `beforeinput`.

## Late answers

```ts
const held = await failures.holdAnswers(device, /\/api\/app\/memos\?since=/);
await tab.goto(server.url);
await app.sync(tab);
await held.arrived;
// Here the answer is on its way: type, delete, change screens
await app.cards(tab).first().fill("受け取りの途中で書いた");
await held.release();
```

Memos are sent to `/api/app/memos/<id>` with `PATCH`, and images to `/api/app/images/<id>/<kind>` with `PUT`.

## Images

```ts
const strip = await files.drawImage(tab, 60, 6000);
await files.attach(tab.locator("form:has(textarea)"), ["public/pwa-512.png"]);
await files.paste(composer, [strip]);
await files.drop(composer, [strip]);
await tab.getByRole("list", { name: "添付する画像" }).locator("img").nth(2).waitFor();
await add.click();
```

## Time zones, slow devices and phones

```ts
// Another time zone, and a clock of its own: set it before the page loads
const newYork = await app.newDevice(browser, { timezoneId: "America/New_York" });
const newYorkTab = await app.openTab(newYork, server.url, "New York");
await app.signIn(newYorkTab);
await newYorkTab.clock.install({ time: new Date("2026-12-31T23:59:50-05:00") });
await newYorkTab.reload();
await newYorkTab.clock.fastForward("00:20");
console.log(await newYorkTab.evaluate(() => new Date().toString()));

// A slow device
const speedUp = await failures.slowDown(tab);
await composer.fill("遅い端末から");
await add.click();
await speedUp();

// A phone: a finger instead of a mouse
const phone = await app.newDevice(browser, app.PHONE);
const phoneTab = await app.openTab(phone, server.url, "phone");
await app.signIn(phoneTab);
await phoneTab.getByLabel("メモを入力").tap();
await phoneTab.keyboard.insertText("スマホから");
await phoneTab.getByRole("button", { name: "追加", exact: true }).tap();
```

The Worker keeps the real time; only the page's clock changes.
