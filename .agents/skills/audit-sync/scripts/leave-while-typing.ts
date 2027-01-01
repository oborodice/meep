// 打ってすぐに画面を離れると、何文字が失われるかを、打つ所と離れ方ごとに数える(.agents/project/criteria/sync.md の H1)。
// どれだけなら失ってよいかは決めない
import type { Locator, Page } from "playwright";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import * as app from "../../audit/scripts/app/app.ts";
import { typeAtEnd } from "../../audit/scripts/app/input.ts";
import { prepareEmpty } from "../../audit/scripts/app/prepare.ts";
import { lostLetters } from "./lost-letters.ts";
import { crash, setVisibility } from "./sync-failures.ts";

// 同じ離れ方でも、保存できる回とできない回があるため、くり返す
const TIMES = 15;
const LENGTH = 6;
// 途中でサーバが止まらないように。約2分で終わったため(2026-12-26)、遅い PC でも足りる長さ
const MINUTES = 15;

const USAGE = `usage: node <skills>/audit-sync/scripts/leave-while-typing.ts <port> [<browser>]
Deletes the local data and builds the app. Then, for each place to type and each way to leave, it types
${LENGTH} letters without a pause, leaves the page right after the last one, opens it again and counts the
letters that are gone, ${TIMES} times. <browser> is the path of a full Chromium; without it, the headless
shell runs. Takes about two minutes; stop a server on that data before.`;

const CARD = "カード";
const renameButton = async (tab: Page) => app.renameCategoryButton(await app.openMenu(tab));

interface Place {
  // 打つ欄を出す
  open: (tab: Page) => Promise<Locator>;
  // 開き直した画面に残っている中身
  read: (tab: Page) => Promise<string>;
}
const PLACES: Record<string, Place> = {
  composer: {
    open: async (tab) => app.composerField(tab),
    read: (tab) => app.composerField(tab).inputValue(),
  },
  card: {
    open: async (tab) => app.cards(app.cardOf(tab, CARD)),
    read: (tab) => app.cards(app.cardOf(tab, CARD)).inputValue(),
  },
  "category's name": {
    open: async (tab) => {
      const button = await renameButton(tab);
      await button.hover();
      await button.click();
      // 前の名前に足していくと、長さの上限に届いてしまう
      await app.categoryNameField(tab).fill("");
      return app.categoryNameField(tab);
    },
    read: async (tab) =>
      /「(.*)」/.exec((await (await renameButton(tab)).getAttribute("aria-label"))!)![1],
  },
};

const WAYS: Record<string, (tab: Page) => Promise<unknown>> = {
  closed: (tab) => tab.close(),
  "closed with runBeforeUnload": (tab) =>
    Promise.all([tab.waitForEvent("close"), tab.close({ runBeforeUnload: true })]),
  reloaded: (tab) => tab.reload(),
  "left for about:blank": (tab) => tab.goto("about:blank"),
  "hidden, then dropped": async (tab) => {
    await setVisibility(tab, "hidden");
    await crash(tab);
  },
  crashed: crash,
};

async function tryPlace(browser: app.Browser, url: string, name: string): Promise<void> {
  const { open, read } = PLACES[name];
  const device = await app.newDevice(browser);
  let tab = await app.openQuietTab(device, url, name);
  await app.signIn(tab);
  let count = 0;
  for (const [way, leave] of Object.entries(WAYS)) {
    const lost: number[] = [];
    while (lost.length < TIMES) {
      const field = await open(tab);
      const before = await field.inputValue();
      // 前の回の残りと見分けられるように、回ごとに違うものを打つ
      const typed = `r${++count}`.padEnd(LENGTH, "x");
      await typeAtEnd(field, typed);
      await leave(tab);
      if (tab.isClosed()) tab = await app.openQuietTab(device, url, name);
      else if (tab.url() === "about:blank") await tab.goto(url);
      await tab.locator(app.CARD).first().waitFor();
      await tab.waitForTimeout(app.SETTLE_MS);
      lost.push(lostLetters(before, typed, await read(tab)));
    }
    console.log(`${name}, ${way}: ${lost.join(" ")}`);
  }
}

async function run(port: number, executablePath?: string): Promise<void> {
  const server = await app.startServer(port, { minutes: MINUTES });
  const browser = await app.startBrowser([], { executablePath });
  const tab = await app.openTab(await app.newDevice(browser), server.url);
  await app.signIn(tab);
  await app.addCategory(tab, "カテゴリ");
  await app.sendMemos(tab, [{ body: CARD }]);
  await tab.context().close();
  await Promise.all(Object.keys(PLACES).map((name) => tryPlace(browser, server.url, name)));
  await browser.close();
  await server.stop();
}

export async function main(
  args: string[],
  shell: Shell,
  tryAll: (port: number, browser?: string) => Promise<void>,
): Promise<number> {
  const read = readArgs(
    {},
    ({ positionals: [port, browser, ...rest] }) =>
      /^[1-9]\d*$/.test(port ?? "") && browser !== "" && rest.length === 0,
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const [port, browser] = read.positionals;
  try {
    await app.checkPort(Number(port));
    prepareEmpty(shell);
    await tryAll(Number(port), browser);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell, run));
