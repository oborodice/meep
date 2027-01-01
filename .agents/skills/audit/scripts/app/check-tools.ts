// 監査の道具(app.ts・contents.ts・files.ts・input.ts の typeAtEnd)が、今のアプリにまだ合うかを、本物のアプリを短く使って確かめる。
// 道具のテストはアプリの代わりを使うため、ボタンの名前や API の道のりが変わっても通ってしまう。CI がプルリクエストごとに動かす。
// 触れないもの: 端末に入れる putMemos と、ファイルを貼り付ける paste・落とす drop
import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import { readArgs, showUsage } from "../../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import * as app from "./app.ts";
import * as contents from "./contents.ts";
import { answerWith } from "./failures.ts";
import { attach, drawImage } from "./files.ts";
import { typeAtEnd } from "./input.ts";
import { prepare } from "./prepare.ts";

const USAGE = `usage: node <skills>/audit/scripts/app/check-tools.ts <free port>
Builds the app and uses it once with the tools that the audits share, to see that they still fit it.
Adds a few memos and a category to this checkout's local data.
It also fails, with nothing wrong in the tools, in a checkout where:
- a .dev.vars sets another passphrase: the sign-in is refused
- the local data holds thousands of memos: they take too long to arrive`;

// この道具のほかにも、同じ名前を自分で持つスクリプトがある(states.ts・random-operations.ts 等)
const WHAT_TO_DO = `If the app itself still works, a name that the tools use has changed: search .agents/ for the old one.
Causes in the checkout: check-tools.ts --help`;

// 進まない動作があるとき、終わらせるまで(分)。ふつうは、ビルドも入れて約25秒、CPU を取り合っても60秒だった(CPU が2つの Linux。2026-12-25)
const MINUTES = 2;
// 切り替えた後の読み直しを待つ長さ。更新のボタンを待つ時間(app.ts の10秒)より長くし、ボタンがないときに、そちらの訳が先に出るようにする
const RELOAD_MS = 20_000;

// name の動作をする。できなければ、どこが合わなくなったかが分かるように、名前を付けて投げる
async function step(name: string, act: () => Promise<unknown>): Promise<void> {
  // 待ち続けて外から止められても、どこかが分かるように、始める前に出す
  console.log(name);
  try {
    await act();
  } catch (error) {
    const reason = `Can't ${name}: ${failureText(error)}`;
    throw new Error(`${reason}\n${WHAT_TO_DO}`, { cause: error });
  }
}

async function untilNoticed(tab: Page): Promise<void> {
  const isNoticed = async () => (await app.notices(tab)).length > 0;
  await app.waitUntil(tab, isNoticed, "No notice on the screen");
}

// 送り終えるまで待ち、本文が body のメモが、端末にもサーバにも、ゴミ箱に入ったものとしてあるかを見る
async function expectTrashedEverywhere(tab: Page, body: string): Promise<void> {
  const isSent = async () => (await contents.stored(tab))?.outbox.length === 0;
  await app.waitUntil(tab, isSent, "The outbox isn't empty");
  for (const held of [await contents.stored(tab), await contents.onServer(tab)]) {
    const memo = held?.memos.find((memo) => memo.body === body);
    if (memo?.trashedAt == null) throw new Error(`Not in the trash: ${JSON.stringify(memo)}`);
  }
}

// port でビルドしたアプリを出し、道具をひと通り使う
async function useTools(port: number): Promise<void> {
  const server = await app.startServer(port, { minutes: MINUTES });
  const browser = await app.startBrowser();
  // 前の回のメモと取り違えないように、回ごとに変える
  const run = randomUUID().slice(0, 8);
  const [edited, inCategory, sent] = ["直した", "カテゴリの中", "画面を通さない"].map(
    (text) => `${text} ${run}`,
  );

  const laptop = await app.newDevice(browser);
  const tab = await app.openTab(laptop, server.url);
  await step("sign in", () => app.signIn(tab));
  await step("write and edit a memo", async () => {
    await app.write(tab, run);
    await app.edit(tab, run, edited);
    await app.untilShown(tab, edited);
    const isKept = async () =>
      (await contents.stored(tab))?.memos.some(({ body }) => body === edited) ?? false;
    await app.waitUntil(tab, isKept, "The device didn't store the edit");
  });
  await step("type at the end of a long memo", async () => {
    const long = `${run}-`.repeat(10);
    await app.write(tab, long);
    await typeAtEnd(app.cards(app.cardOf(tab, long)), "end");
    await app.untilShown(tab, `${long}end`);
  });
  await step("add a category and write in it", async () => {
    await app.addCategory(tab, run);
    await app.write(tab, inCategory);
    await app.untilShown(tab, inCategory);
    await app.goTo(tab, "全てのメモ");
  });
  await step("attach an image", async () => {
    await attach(app.composer(tab), [await drawImage(tab, 40, 40)]);
    await app.composer(tab).getByRole("button", { name: "画像1を拡大表示" }).waitFor();
    await app.write(tab, "");
    await app.imageButton(tab.locator(app.CARD).first(), 1).waitFor();
  });
  await step("send a memo without the page and receive it", async () => {
    await app.sendMemos(tab, [{ body: sent }]);
    await app.sync(tab);
    await app.untilShown(tab, sent);
  });
  await step("trash a memo", async () => {
    await app.trashButton(app.cardOf(tab, sent)).click();
    await untilNoticed(tab);
    await app.goTo(tab, "ゴミ箱");
    await app.untilShown(tab, sent);
  });
  await step("restore a memo and trash it again", async () => {
    await app.restoreButton(app.cardOf(tab, sent)).click();
    await app.goTo(tab, "全てのメモ");
    await app.untilShown(tab, sent);
    await app.trashButton(app.cardOf(tab, sent)).click();
    await app.goTo(tab, "ゴミ箱");
    await app.untilShown(tab, sent);
  });
  await step("read what the device and the server hold", async () => {
    await contents.untilStored(tab, 1);
    await expectTrashedEverywhere(tab, sent);
  });
  await step("reload with the Service Worker", async () => {
    await app.reloadWithServiceWorker(tab);
    await app.untilShown(tab, sent);
  });
  await step("change to a new version", async () => {
    const restore = await answerWith(laptop, "**/api/app/**", 409);
    await app.sync(tab);
    await untilNoticed(tab);
    await restore();
    await Promise.all([app.update(tab), tab.waitForEvent("load", { timeout: RELOAD_MS })]);
  });
  await step("sign in, move and edit on a phone", async () => {
    const phone = await app.openTab(await app.newDevice(browser, app.PHONE), server.url);
    await app.signIn(phone);
    // 引き出してあるメニューからも移れるか
    await app.openMenu(phone);
    await app.goTo(phone, run);
    await app.edit(phone, inCategory, `${inCategory} 2`);
  });
  await step("sign out", async () => {
    await app.signOut(tab);
    await app.passphraseField(tab).waitFor();
  });

  await browser.close();
  await server.stop();
}

// use は、用意したアプリを port で出して、道具を使う。合わなければ投げる
export async function main(
  args: string[],
  shell: Shell,
  use: (port: number) => Promise<void>,
): Promise<number> {
  const parsed = readArgs(
    {},
    ({ positionals }) => positionals.length === 1 && /^[1-9]\d*$/.test(positionals[0]),
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    prepare(shell);
    await use(Number(parsed.positionals[0]));
    console.log("The tools fit the app");
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell, useTools));
