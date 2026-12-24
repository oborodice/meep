// 端末2台(1台はタブ2つ)で、種(seed)から決めたでたらめな操作と失敗を続け、最後に全部つないで落ち着かせ、
// 端末・タブ・サーバが同じになるかを見る。使い方は ../trying-out.md

import type { BrowserContext, Locator, Page } from "playwright";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { failureText, printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import * as app from "../../audit/scripts/app.ts";
import { attach } from "../../audit/scripts/files.ts";
import { answerWith, failWrites, holdAnswers } from "../../audit/scripts/failures.ts";
import { prepareEmpty } from "../../audit/scripts/prepare.ts";
import { disagreements, tagOf } from "./agreement.ts";
import { onServer, stored } from "./contents.ts";
import { pick, randomFrom, type Random } from "./random.ts";
import { crash, loseAnswers, loseRequests, setVisibility, suspend } from "./sync-failures.ts";

const USAGE = `usage: node .claude/skills/audit-sync/scripts/random-operations.ts <port> <seed> [--without <operation>]
Deletes the local data and builds the app, runs random operations with failures on two devices
for about a minute, then compares them with the server. Stop a server on that data before.
--without runs the same operations, but skips those of that name, such as suspend.`;

// 1分余りで終わる数にした
const STEPS = 120;
// 失敗させる通信(メモ・カテゴリ・画像を送るものと、受け取るもの)
const REQUESTS = [
  "**/api/app/memos/*",
  "**/api/app/categories/*",
  "**/api/app/images/**",
  "**/api/app/*?since=*",
];
// 途中で相手が消えた等で、できなくなった操作を、あきらめるまで。遅いだけの操作までやめないように、長めにする
// (3回の360操作で測ると、できたものは、止める・読み直すものを除いて、一番遅くて2.5秒だった。2026-12-24)
const STEP_TIMEOUT_MS = 3000;
// 打った文字の保存(SAVE_DELAY_MS。0.5秒)を待ってから、読み直す・落とす。保存の前に離れたときのことは、
// ../checklist.md の H1 で見る
const SAVED_MS = 800;
// つなぎ直してから、同じになるのを待つ時間。同じになった回は、3.1秒と5.3秒だった(2026-12-24)
const QUIET_MS = 30_000;
// 同期のボタンを押してから、比べるまで。違えば QUIET_MS まで比べ直すため、短くてよい
const SYNCED_MS = 1000;

// 下は、操作の途中や合間にほかのことが重なるように選んだ長さで、決まりはない。
// タブを止めておく時間。ほかの端末の同期は、その間も続く(同じ端末のほかのタブは、通信が止まることがある)
const SUSPENDED_MS = 1500;
// 付けた画像を小さくしている途中で、次の操作に移る
const RESIZING_MS = 400;
// 裏に回しておく時間
const HIDDEN_MS = 200;
// 端末に保存できない時間。打った文字の保存が、その間に始まる長さ
const FULL_MS = 600;
// 操作の間は、これより短い、でたらめな時間をあける
const MAX_PAUSE_MS = 250;

type Undo = () => Promise<unknown>;
// 端末と、開いているタブ、起こした失敗の終わらせ方
type Side = { device: BrowserContext; tabs: Page[]; undo: Undo[] };
type Step = { side: Side; tab: Page; random: Random };
// 名前: [出やすさ, 操作]
// 触ったメモがあれば、その印を返す
type Operations = Record<string, [number, (step: Step) => Promise<string | void>]>;
type Result = { written: number; deleted: number; found: string[] };

const goTo = (tab: Page, name: string) => tab.getByRole("link", { name }).first().click();
const confirm = (tab: Page, name: string) =>
  tab.locator("dialog[open]").getByRole("button", { name }).click();

async function pickOne(all: Locator, random: Random): Promise<Locator> {
  const count = await all.count();
  if (count === 0) throw new Error("Nothing to pick from");
  return all.nth(Math.floor(random() * count));
}
// カードは、選んだ後に並びが変わっても同じものを指すように、ID で持つ
async function pickCard({ tab, random }: Step): Promise<Locator> {
  const card = await pickOne(tab.locator("article[data-memo-id]"), random);
  return tab.locator(`article[data-memo-id="${await card.getAttribute("data-memo-id")}"]`);
}
const tagIn = async (card: Locator) => tagOf(await app.cards(card).inputValue());
// 失敗を起こし、recover の操作まで続ける
const failUntilRecovered = async ({ side }: Step, start: Promise<Undo>) =>
  void side.undo.push(await start);

async function recover(side: Side): Promise<void> {
  for (const undo of side.undo.splice(0)) await undo();
}

// わざと起こした失敗がコンソールを埋めるため、出さない
async function openQuietTab(device: BrowserContext, url: string): Promise<Page> {
  const tab = await app.openTab(device, url);
  tab.removeAllListeners("console");
  return tab;
}

function operations(written: Set<string>, deleted: Set<string>): Operations {
  let count = 0;
  const writeHere = async (tab: Page) => {
    const tag = `#${++count}`;
    await app.write(tab, tag);
    written.add(tag);
    return tag;
  };
  const nameCategory = async (tab: Page) => {
    await tab.getByLabel("カテゴリの名前").fill(`カテゴリ${++count}`);
    await tab.keyboard.press("Enter");
  };

  return {
    write: [8, async ({ tab }) => (await goTo(tab, "全てのメモ"), writeHere(tab))],
    writeInCategory: [
      4,
      async ({ tab, random }) => {
        await (await pickOne(tab.locator('a[href*="categor"]'), random)).click();
        return writeHere(tab);
      },
    ],
    edit: [
      14,
      async (step) => {
        const body = app.cards(await pickCard(step));
        if (!(await body.isEditable())) throw new Error("In the trash");
        const tag = tagOf(await body.inputValue());
        await body.fill(`${tag} e${++count}`);
        if (step.random() < 0.5) await body.blur();
        return tag;
      },
    ],
    trash: [
      6,
      async (step) => {
        await goTo(step.tab, "全てのメモ");
        const card = await pickCard(step);
        const tag = await tagIn(card);
        await card.getByRole("button", { name: /を削除$/ }).click();
        if (step.random() < 0.3) await step.tab.getByRole("button", { name: "元に戻す" }).click();
        return tag;
      },
    ],
    restore: [
      3,
      async (step) => {
        await goTo(step.tab, "ゴミ箱");
        const card = await pickCard(step);
        const tag = await tagIn(card);
        await card.getByRole("button", { name: /を復元$/ }).click();
        return tag;
      },
    ],
    deleteForever: [
      2,
      async (step) => {
        await goTo(step.tab, "ゴミ箱");
        const card = await pickCard(step);
        const tag = await tagIn(card);
        await card.getByRole("button", { name: /を完全削除$/ }).click();
        await confirm(step.tab, "完全に削除");
        deleted.add(tag);
        return tag;
      },
    ],
    attach: [
      4,
      async (step) => {
        await goTo(step.tab, "全てのメモ");
        const card = await pickCard(step);
        await app.cards(card).focus();
        await attach(card, ["public/pwa-512.png"]);
        await step.tab.waitForTimeout(RESIZING_MS);
        return tagIn(card);
      },
    ],
    addCategory: [
      3,
      async ({ tab }) => {
        await tab.getByRole("button", { name: "カテゴリを追加" }).click();
        await nameCategory(tab);
      },
    ],
    renameCategory: [
      3,
      async ({ tab, random }) => {
        const buttons = tab.getByRole("button", { name: /の名前を変更$/ });
        await (await pickOne(buttons, random)).click({ force: true });
        await nameCategory(tab);
      },
    ],
    deleteCategory: [
      4,
      async ({ tab, random }) => {
        const buttons = tab.getByRole("navigation").getByRole("button", { name: /を削除$/ });
        await (await pickOne(buttons, random)).click({ force: true });
        await confirm(tab, "削除");
      },
    ],
    sync: [4, ({ tab }) => app.sync(tab)],
    offline: [
      3,
      async ({ side }) => {
        await side.device.setOffline(true);
        side.undo.push(() => side.device.setOffline(false));
      },
    ],
    loseRequests: [
      4,
      (step) =>
        failUntilRecovered(step, loseRequests(step.side.device, pick(REQUESTS, step.random))),
    ],
    loseAnswers: [
      5,
      (step) =>
        failUntilRecovered(step, loseAnswers(step.side.device, pick(REQUESTS, step.random))),
    ],
    refuse: [
      2,
      (step) =>
        failUntilRecovered(step, answerWith(step.side.device, pick(REQUESTS, step.random), 500)),
    ],
    holdAnswers: [
      5,
      async ({ side, random }) => {
        const held = await holdAnswers(side.device, pick(REQUESTS, random));
        side.undo.push(held.release);
      },
    ],
    recover: [9, ({ side }) => recover(side)],
    hide: [
      2,
      async ({ tab }) => {
        await setVisibility(tab, "hidden");
        await tab.waitForTimeout(HIDDEN_MS);
        await setVisibility(tab, "visible");
      },
    ],
    // 止めたタブには何も頼めないため、次の操作の前に動かす
    suspend: [
      4,
      async ({ tab }) => {
        const resume = await suspend(tab);
        await new Promise((resolve) => setTimeout(resolve, SUSPENDED_MS));
        resume();
      },
    ],
    reload: [
      2,
      async ({ tab }) => {
        await tab.waitForTimeout(SAVED_MS);
        await tab.reload();
      },
    ],
    crash: [
      1,
      async ({ side, tab }) => {
        await tab.waitForTimeout(SAVED_MS);
        const url = new URL(tab.url()).origin;
        await crash(tab);
        side.tabs[side.tabs.indexOf(tab)] = await openQuietTab(side.device, url);
      },
    ],
    fillStorage: [
      1,
      async ({ tab }) => {
        const restore = await failWrites(tab);
        await tab.waitForTimeout(FULL_MS);
        await restore();
      },
    ],
  };
}

async function openSide(browser: app.Browser, url: string, tabs: number): Promise<Side> {
  const device = await app.newDevice(browser);
  const first = await openQuietTab(device, url);
  await app.signIn(first);
  // オフラインでも開けるように
  await app.reloadWithServiceWorker(first);
  const others = Array.from({ length: tabs - 1 }, () => openQuietTab(device, url));
  return { device, tabs: [first, ...(await Promise.all(others))], undo: [] };
}

// 全部つなぎ、同じになるまで(ならなければ QUIET_MS まで)待って、残った食い違いを返す
async function settle(sides: Side[], written: Set<string>, deleted: Set<string>) {
  const tabs = sides.flatMap((side) => side.tabs);
  for (const side of sides) {
    await recover(side);
    // ここからは、できない操作はないため、遅いだけのものを待つ
    side.device.setDefaultTimeout(QUIET_MS);
  }
  for (const tab of tabs) {
    await tab.keyboard.press("Escape");
    await goTo(tab, "全てのメモ");
    // カーソルのあるカードには、ほかの端末の変更を出さないため
    await tab.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  }
  const deadline = Date.now() + QUIET_MS;
  for (;;) {
    for (const tab of tabs) await app.sync(tab).catch(() => {});
    await tabs[0].waitForTimeout(SYNCED_MS);
    const states = [];
    for (const { tabs } of sides) {
      const held = await stored(tabs[0]);
      if (!held) throw new Error("A device has no database");
      states.push({ stored: held, shown: await Promise.all(tabs.map(app.shown)) });
    }
    const found = disagreements(await onServer(tabs[0]), states, written, deleted);
    if (found.length === 0 || Date.now() > deadline) return found;
  }
}

// 途中で止まったときに、訳が分かるように、それぞれのタブに出ているものを書き出す
async function printTabs(sides: Side[]): Promise<void> {
  for (const [i, { tabs }] of sides.entries())
    for (const [j, tab] of tabs.entries())
      console.log(`${i}.${j} ${tab.url()}\n${await tab.ariaSnapshot().catch(failureText)}`);
}

async function run(port: number, seed: number, without?: string): Promise<Result> {
  const server = await app.startServer(port);
  const browser = await app.startBrowser();
  const sides = [await openSide(browser, server.url, 1), await openSide(browser, server.url, 2)];
  for (const { device } of sides) device.setDefaultTimeout(STEP_TIMEOUT_MS);

  const [written, deleted] = [new Set<string>(), new Set<string>()];
  const table = Object.entries(operations(written, deleted));
  const bag = table.flatMap(([name, [weight, operate]]) =>
    Array.from({ length: weight }, () => ({ name, operate })),
  );
  const random = randomFrom(seed);
  for (let i = 0; i < STEPS; i++) {
    const side = pick(sides, random);
    const tab = pick(side.tabs, random);
    const { name, operate } = pick(bag, random);
    const place = `${sides.indexOf(side)}.${side.tabs.indexOf(tab)}`;
    // 操作の中で引く数は、画面の都合で個数が変わるため、次の操作の選び方に響かないように分ける
    const step = { side, tab, random: randomFrom(seed * STEPS + i) };
    const outcome =
      name === without
        ? "(skipped)"
        : await operate(step).then(
            (tag) => tag ?? "",
            () => "(not possible)",
          );
    console.log(`${place} ${name} ${outcome}`.trimEnd());
    await new Promise((resolve) => setTimeout(resolve, random() * MAX_PAUSE_MS));
  }

  const found = await settle(sides, written, deleted).catch(async (error) => {
    await printTabs(sides);
    throw error;
  });
  await browser.close();
  await server.stop();
  return { written: written.size, deleted: deleted.size, found };
}

// operate は、用意したアプリで port と seed の操作を、名前が without のものを除いて続け、残った食い違いを返す。
// 種が同じでも、始まりが違えば別のことが起きるため、いつも空のデータから始める
export async function main(
  args: string[],
  shell: Shell,
  operate: (port: number, seed: number, without?: string) => Promise<Result>,
): Promise<number> {
  const parsed = readArgs(
    { without: { type: "string" } },
    ({ positionals, values: { without } }) =>
      positionals.length === 2 &&
      positionals.every((n) => /^[1-9]\d*$/.test(n)) &&
      (without === undefined || Object.hasOwn(operations(new Set(), new Set()), without)),
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [port, seed] = parsed.positionals.map(Number);
  try {
    prepareEmpty(shell);
    const { written, deleted, found } = await operate(port, seed, parsed.values.without);
    console.log(`Seed ${seed}: ${written} written, ${deleted} deleted for good`);
    console.log(found.length === 0 ? "Everything agrees" : found.join("\n"));
    return found.length === 0 ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell, run));
