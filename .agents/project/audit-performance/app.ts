// 監査の測るスクリプト(audit-performance のスキル)が読む、Meep の用意と使い方。形は、それらの --help が言う
import type { Page } from "playwright";
import * as app from "../audit/scripts/app.ts";
import { putMemos, untilStored } from "../audit/scripts/contents.ts";
import { intercept } from "../audit/scripts/failures.ts";
import { drawImage } from "../audit/scripts/files.ts";
import { fillD1 } from "./scripts/fill-d1.ts";
import { lastSeq, memoId, type Data, type Row } from "./scripts/large-data.ts";

export { FEW as few, MANY as many } from "./scripts/large-data.ts";
export { IN_JAPAN as device, prepareOn as prepare } from "../audit/scripts/app.ts";
export { requests } from "./scripts/jobs.ts";

export const fill = (memos: number): Data => fillD1(memos, Date.now());

export const start = (port: number, minutes: number) => app.startServer(port, { minutes });

// 画像の中身は R2 に置いていないため、どれにも同じ絵を返す。大きさは、縮めたサムネイルと同じ
export async function prepareTab(tab: Page): Promise<void> {
  const { buffer } = await drawImage(tab, 400, 400, { type: "webp" });
  await tab
    .context()
    .route(/\/api\/app\/images\//, (route) =>
      route.fulfill({ body: buffer, contentType: "image/webp" }),
    );
}

// サインインの画面の、パスフレーズの欄
export const firstScreen = 'input[type="password"]';
export { CARD as entry, signIn } from "../audit/scripts/app.ts";

// サーバの行を、端末が持つ形(shared/memo.ts の Memo)にする
const memoOf = (row: Row) => ({
  id: row.id,
  body: row.body,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  trashedAt: row.trashed_at,
  categoryId: row.category_id,
  images: JSON.parse(String(row.images)) as unknown,
});

export async function openFilled(tab: Page, url: string, data: Data): Promise<void> {
  const seq = lastSeq(data);
  const live = data.memos.filter((row) => row.deleted_at === null).map(memoOf);
  // 入れて読み直すまでに、アプリが自分で全てのメモを受け取り始めないように。カテゴリは、サーバのものをそのまま渡す
  const all = /\/api\/app\/changes\?.*memosSince=0$/;
  const restore = await intercept(tab.context(), all, async (route) => {
    const response = await route.fetch();
    const json = { ...(await response.json()), memos: [], memosSeq: seq, more: false };
    await route.fulfill({ response, json });
  });
  await tab.goto(url);
  await app.signIn(tab);
  await putMemos(tab, live, seq);
  await app.reloadWithServiceWorker(tab);
  await tab.locator(app.CARD).first().waitFor();
  await restore();
}

// アプリは、少しずつ保存し、終わってから1度に出すため、保存し終えるほうが先になる
export const arrivals = {
  "first memo shown": (tab: Page) => tab.locator(app.CARD).first().waitFor(),
  "newest shown": (tab: Page) => app.cardWithId(tab, memoId(0)).waitFor(),
  "all stored": (tab: Page, data: Data) => untilStored(tab, lastSeq(data)),
};

export const screens = ["カテゴリ0", "ゴミ箱", "全てのメモ"].map(
  (name) => (tab: Page) => app.goTo(tab, name),
);

// 測るスクリプトが渡す道具のうち、使うもの
interface Tools {
  measure: (name: string, act: () => Promise<unknown>) => Promise<void>;
  // n は何回目か(0から)。before は、毎回その前にする、測らないこと
  repeat: (
    name: string,
    act: (n: number) => Promise<unknown>,
    before?: () => Promise<unknown>,
  ) => Promise<void>;
  untilQuiet: (tab: Page) => Promise<void>;
  scrollTo: (tab: Page, end: "top" | "bottom") => Promise<void>;
}

const RUNS = 3;
// 「カードが多い」とみなす枚数(../criteria/performance.md)。少ない方のメモ(FEW)も、この数だけある
const MANY_CARDS = 200;
// 向きを変えたスマホの画面
const TALL = { width: 390, height: 844 };
const WIDE = { width: 844, height: 390 };
// large-data.ts の、短い・長いメモの場所
const SHORT_MEMO = 0;
const LONG_MEMO = 3;

async function edit(tab: Page, { repeat }: Tools): Promise<void> {
  const type = () => tab.keyboard.press("a");
  await app.composerField(tab).focus();
  await repeat("type in the composer", type);
  await app.composerField(tab).fill("");
  await app.cards(tab).nth(SHORT_MEMO).focus();
  await repeat("type in a short memo", type);
  await app.cards(tab).nth(LONG_MEMO).focus();
  await repeat("type in a long memo", type);
  await repeat("add a memo", (n) => app.write(tab, `書いた${n}`));
  const trash = app.trashButton(tab.locator(app.CARD).first());
  await repeat("trash a memo", () => trash.click());
  // 元に戻せるのは、最後に入れた1つだけのため、戻すたびに、その前に入れる
  await repeat(
    "undo the trashing",
    () => app.undoButton(tab).click(),
    () => trash.click(),
  );
  await repeat("receive a change", async (n) => {
    const body = `ほかの端末で直した${n}`;
    await app.sendMemos(tab, [{ id: memoId(LONG_MEMO + 1), body }]);
    await app.sync(tab);
    await app.untilShown(tab, body);
  });
  await app.goTo(tab, "ゴミ箱");
  const restore = app.restoreButton(tab.locator(app.CARD).first());
  await repeat("restore from the trash", () => restore.click());
}

async function browse(tab: Page, { measure, repeat, untilQuiet, scrollTo }: Tools): Promise<void> {
  // 初めて開くときは、カードを作る所から始まり、2回目とは仕事が違うため、分けて出す
  for (const time of ["first time", ...Array<string>(RUNS).fill("again")]) {
    await measure(`open the trash, ${time}`, () => app.goTo(tab, "ゴミ箱"));
    await measure(`open a category, ${time}`, () => app.goTo(tab, "カテゴリ0"));
    await measure(`back to all the memos, ${time}`, () => app.goTo(tab, "全てのメモ"));
  }
  // どの回も、まだ出していないカードを作るため、初めの1回も測る
  for (let n = 0; n < RUNS; n++)
    await measure("scroll to the next cards", () => scrollTo(tab, "bottom"));
  // カードをたくさん出した画面にする(測らない)
  while ((await app.cards(tab).count()) < MANY_CARDS) {
    await scrollTo(tab, "bottom");
    await untilQuiet(tab);
  }
  await scrollTo(tab, "top");
  await app.cards(tab).nth(SHORT_MEMO).focus();
  await repeat(`type, with ${MANY_CARDS} cards shown`, () => tab.keyboard.press("a"));
  for (const viewport of [TALL, WIDE]) {
    await measure(`turn the phone, with ${MANY_CARDS} shown`, () => tab.setViewportSize(viewport));
  }
}

// edit: 打つ・足す・捨てる・戻す・受け取る。screens: 画面を移る・送る・スマホの向きを変える
export const actions = { edit, screens: browse };

// 数えるのは、worker/ のテストの中
export const usageTest = {
  path: "worker/audit-performance-usage.integration.test.ts",
  project: "worker",
  counts: ".agents/project/audit-performance/scripts/usage.worker.ts",
};
