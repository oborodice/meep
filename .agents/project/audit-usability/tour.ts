// 監査の tour.ts(audit-usability のスキル)が読む、Meep の出し方と、巡る状態: 監査のたびに、同じ手順で行けるもの。
// それ以外の行き方は ../audit-accessibility/states.md。形は、tour.ts の --help が言う
import type { BrowserContext, Locator, Page } from "playwright";
import * as app from "../audit/scripts/app.ts";
import * as failures from "../audit/scripts/failures.ts";
import * as files from "../audit/scripts/files.ts";

export { IN_JAPAN as device, prepareOn as prepare } from "../audit/scripts/app.ts";

export const start = (port: number, minutes: number) => app.startServer(port, { minutes });

interface State {
  // 撮った絵のファイルの名前にする
  name: string;
  // メモがまだない時に見る(どれも、メモを入れる前に巡る)
  empty?: true;
  // サインインする前の画面から始める
  signedOut?: true;
  // アプリを開く前に起こしておく失敗
  before?: (device: BrowserContext) => Promise<unknown>;
  // その状態に行き、着いたと分かるものが出るまで待つ。出なければ投げ、着けなかったと伝わる
  show: (tab: Page, device: BrowserContext) => Promise<unknown>;
}

const LONG_NAME = "とても長い名前のカテゴリ".repeat(5).slice(0, 50);
const EMPTY_NAME = "空のカテゴリ";
const LINK = "https://example.com/a/very/long/path/without/any/place/to/break?with=a&long=query";
// 切れる所のない言葉(U20)と、それで始まり、終わりだけが違う名前(U19)
const LONG_WORD = "Donaudampfschifffahrtsgesellschaft".repeat(3);
const ALIKE_NAMES = ["1", "2"].map((end) => LONG_WORD.slice(0, 49) + end);
const LONG_TEXT = `会議の記録\n${"決まったことと、次までにすることを書く。".repeat(40)}`;
const WITH_IMAGES = "写真を付けたメモ";
const API = "**/api/app/**";
const MEMOS = "**/api/app/memos/*";
// 受け取り。memosSince は、この端末がメモを受け取り終えた番号で、新しい端末では 0 から始まる
const RECEIVE = "**/api/app/changes?*";
const FIRST_PAGE = "**/api/app/changes?*memosSince=0";
const IMAGES = "**/api/app/images/**";
const SIGN_IN = "**/auth/sign-in";
// 失敗が続いたときの 429 の本文。shared/api.ts の SIGN_IN_LOCKED_BODY と同じにする
// (shared/ の拡張子のない import は、Node.js では読み込めない)。ずれれば、sign-in-locked に着けなくなる
const LOCKED = { error: "Too many failed attempts" };

const press = (place: Page | Locator, name: string | RegExp) =>
  place.getByRole("button", { name, exact: true }).first().click();

async function select(tab: Page, text: string): Promise<Locator> {
  const card = app.cardOf(tab, text);
  await app.cards(card).click();
  return card;
}

async function openViewer(tab: Page): Promise<void> {
  await app.imageButton(tab.locator(app.CARD), 2).first().click();
  await app.dialog(tab).locator("img").first().waitFor();
}

// サインインし、メモのある状態では、メモが出るまで待つ
export async function enter(tab: Page, { signedOut, empty, before }: State): Promise<void> {
  if (signedOut) return;
  await app.signIn(tab);
  if (empty) return;
  // メモが届く前に起こした失敗は、メモのない画面に出てしまう
  await tab.locator(app.CARD).first().waitFor();
  // 一番上のメモの、並んだ4枚の画像が出るまで
  if (!before) await tab.locator(`${app.CARD} img`).nth(3).waitFor();
}

// 決まった中身を入れる。画像とカテゴリは、画面からしか入れられない
export async function fill(tab: Page): Promise<void> {
  await app.signIn(tab);
  await app.sendMemos(
    tab,
    Array.from({ length: 8 }, (_, i) => ({ body: `短いメモ${i + 1}\n2行目` })),
  );
  await app.sendMemos(tab, [
    { body: `捨てたメモ${LONG_WORD}`, trashedAt: Date.now() },
    { body: LONG_TEXT, trashedAt: Date.now() },
  ]);
  for (const name of [EMPTY_NAME, ...ALIKE_NAMES, LONG_NAME]) await app.addCategory(tab, name);
  await app.write(tab, "カテゴリに入れたメモ");
  await app.goTo(tab, "全てのメモ");
  for (const body of [LONG_TEXT, `リンクのあるメモ\n${LONG_WORD}\n${LINK}`])
    await app.write(tab, body);
  await files.attach(app.composer(tab), [
    await files.drawImage(tab, 1200, 800),
    await files.drawImage(tab, 300, 2400, { color: "white" }),
    await files.drawImage(tab, 2400, 300, { color: "black" }),
    await files.drawImage(tab, 800, 800, { color: "tomato" }),
    await files.drawImage(tab, 800, 1200, { color: "gold" }),
  ]);
  await app.write(tab, WITH_IMAGES);
  await app.sync(tab);
  await tab.getByText("同期しました。").waitFor();
}

// 初めの1ページだけが届き、続きの答えが来ない
async function holdAfterFirstPage(device: BrowserContext): Promise<void> {
  await failures.holdAnswers(device, RECEIVE);
  await failures.intercept(device, FIRST_PAGE, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), more: true } });
  });
}

export const states: State[] = [
  { name: "sign-in", signedOut: true, show: (tab) => app.passphraseField(tab).waitFor() },
  {
    name: "sign-in-wrong",
    signedOut: true,
    before: (device) => failures.answerWith(device, SIGN_IN, 401),
    show: async (tab) => {
      await app.submitPassphrase(tab, "違う");
      await tab.getByRole("alert").getByText("パスフレーズが違います。").waitFor();
    },
  },
  {
    name: "sign-in-locked",
    signedOut: true,
    before: (device) => failures.answerWith(device, SIGN_IN, 429, { "retry-after": "600" }, LOCKED),
    show: async (tab) => {
      await app.submitPassphrase(tab, "違う");
      await tab.getByText("10分ほど").waitFor();
    },
  },
  {
    name: "sign-in-waiting",
    signedOut: true,
    before: (device) => failures.holdAnswers(device, SIGN_IN),
    show: async (tab) => {
      await app.submitPassphrase(tab, app.PASSPHRASE);
      await tab.locator("button[aria-busy=true]").waitFor();
    },
  },
  {
    name: "storage-blocked",
    signedOut: true,
    before: failures.blockLocalStorage,
    show: (tab) => tab.getByText("このブラウザの設定では使えません。").waitFor(),
  },
  {
    name: "first-receipt",
    signedOut: true,
    before: (device) => failures.holdAnswers(device, RECEIVE),
    show: async (tab) => {
      await app.signIn(tab);
      await tab.getByText("メモを受け取っています。").waitFor();
    },
  },
  {
    name: "first-receipt-fails",
    signedOut: true,
    before: (device) => failures.answerWith(device, RECEIVE, 500),
    show: async (tab) => {
      await app.signIn(tab);
      await tab.getByText("メモをまだ受け取れていません。").waitFor();
    },
  },
  {
    name: "first-receipt-offline",
    signedOut: true,
    before: (device) => failures.holdAnswers(device, RECEIVE),
    show: async (tab, device) => {
      // 受け取りの途中で切れた様子にするため、頼むのを待ってから切る
      const asked = tab.waitForRequest(RECEIVE);
      await app.signIn(tab);
      await asked;
      await device.setOffline(true);
      await tab.getByText("オンラインに復帰したらメモを受け取ります。").waitFor();
    },
  },
  {
    name: "first-receipt-partly",
    signedOut: true,
    before: holdAfterFirstPage,
    show: async (tab) => {
      const rest = tab.waitForRequest(/\/changes\?.*memosSince=[1-9]/);
      await app.signIn(tab);
      await rest;
      // 届いた分は、受け取り終えるまで一覧に出ないため、途中で閉じて開き直した端末にする
      await tab.reload();
      await tab.locator(app.CARD).first().waitFor();
      await tab.getByText("メモを受け取っています。").waitFor();
    },
  },
  {
    name: "no-memos",
    empty: true,
    show: (tab) => tab.getByText("メモはまだありません。").waitFor(),
  },
  {
    name: "trash-empty",
    empty: true,
    show: async (tab) => {
      await app.goTo(tab, "ゴミ箱");
      await tab.getByText("ゴミ箱は空です。").waitFor();
    },
  },
  { name: "memos", show: (tab) => app.cardOf(tab, WITH_IMAGES).waitFor() },
  {
    name: "composer-filled",
    show: async (tab) => {
      await files.attach(app.composer(tab), [
        await files.drawImage(tab, 800, 800, { color: "white" }),
        await files.drawImage(tab, 800, 800, { color: "black" }),
      ]);
      await app.composerField(tab).fill(`${LONG_TEXT}\n${LINK}`);
      await app.composer(tab).getByRole("button", { name: "画像2を削除" }).waitFor();
    },
  },
  {
    name: "composer-errors",
    show: async (tab) => {
      await app.composerField(tab).fill("あ".repeat(100_001));
      await files.attach(app.composer(tab), ["package.json"]);
      await tab.getByText("対応していない形式か").waitFor();
    },
  },
  {
    name: "card-selected",
    show: async (tab) => {
      const card = await select(tab, WITH_IMAGES);
      await card.getByRole("button", { name: "完了" }).waitFor();
      await card.scrollIntoViewIfNeeded();
    },
  },
  {
    name: "card-link",
    show: async (tab) => {
      const card = await select(tab, "リンクのあるメモ");
      await tab.keyboard.press("Control+End");
      await tab.keyboard.press("ArrowLeft");
      await card.getByRole("link", { name: /^リンクを開く/ }).waitFor();
    },
  },
  {
    name: "card-long",
    show: async (tab) => {
      const card = app.cardOf(tab, "会議の記録");
      await press(card, /を全て表示$/);
      await card.getByRole("button", { name: /を折りたたむ$/ }).scrollIntoViewIfNeeded();
    },
  },
  {
    name: "undo-notice",
    show: async (tab) => {
      await app.write(tab, "捨てるメモ");
      await app.trashButton(app.cardOf(tab, "捨てるメモ")).click();
      await app.undoButton(tab).waitFor();
    },
  },
  {
    name: "images-unreadable",
    before: (device) => failures.answerWith(device, IMAGES, 500),
    show: (tab) => tab.getByRole("img", { name: "画像1を読み込めませんでした" }).first().waitFor(),
  },
  { name: "category", show: (tab) => app.goTo(tab, LONG_NAME) },
  { name: "category-empty", show: (tab) => app.goTo(tab, EMPTY_NAME) },
  { name: "menu", show: app.openMenu },
  {
    name: "category-adding",
    show: async (tab) => {
      await app.addCategoryButton(await app.openMenu(tab)).click();
      await app.categoryNameField(tab).waitFor();
    },
  },
  {
    name: "category-renaming",
    show: async (tab) => {
      const menu = await app.openMenu(tab);
      const rename = app.renameCategoryButton(menu, LONG_NAME);
      await rename.hover();
      await rename.click();
      await app.categoryNameField(tab).waitFor();
    },
  },
  {
    name: "category-deleting",
    show: async (tab) => {
      const menu = await app.openMenu(tab);
      const remove = app.deleteCategoryButton(menu, ALIKE_NAMES[0]!);
      await remove.hover();
      await remove.click();
      await app.dialog(tab).waitFor();
    },
  },
  { name: "settings", show: app.openSettings },
  { name: "sign-out", show: app.askSignOut },
  {
    name: "sign-out-unsent",
    show: async (tab, device) => {
      await failures.answerWith(device, MEMOS, 500);
      await app.write(tab, "送れないメモ");
      await app.askSignOut(tab);
      await press(app.dialog(tab), "サインアウト");
      await app.dialog(tab).getByText("元に戻せません。").waitFor();
    },
  },
  {
    name: "signing-out",
    show: async (tab, device) => {
      await failures.holdAnswers(device, "**/auth/sign-out");
      await app.askSignOut(tab);
      await press(app.dialog(tab), "サインアウト");
      await app.dialog(tab).getByText("サインアウトしています…").waitFor();
    },
  },
  { name: "trash", show: (tab) => app.goTo(tab, "ゴミ箱") },
  {
    name: "deleting-forever",
    show: async (tab) => {
      await app.goTo(tab, "ゴミ箱");
      await app.deleteForeverButton(app.cardOf(tab, "捨てたメモ")).click();
      await app.dialog(tab).waitFor();
    },
  },
  { name: "viewer", show: openViewer },
  {
    name: "viewer-unreadable",
    before: (device) => failures.answerWith(device, IMAGES, 500),
    show: async (tab) => {
      await app.imageButton(tab.locator(app.CARD), 1).first().click();
      await app.dialog(tab).getByText("画像を読み込めませんでした").waitFor();
    },
  },
  {
    name: "offline",
    show: async (tab, device) => {
      await device.setOffline(true);
      await app.write(tab, "オフラインで書いたメモ");
      await tab.getByText("オフラインです。").waitFor();
    },
  },
  {
    name: "sending-fails",
    show: async (tab, device) => {
      await failures.answerWith(device, MEMOS, 500);
      await app.write(tab, "送れないメモ");
      await tab.getByText("自動で再送信しています。").waitFor();
    },
  },
  {
    name: "saving-fails",
    show: async (tab) => {
      await failures.failWrites(tab);
      await app.write(tab, "保存できないメモ");
      await tab.getByText("この端末に保存できませんでした。").waitFor();
    },
  },
  {
    name: "sync-fails",
    show: async (tab, device) => {
      await failures.answerWith(device, API, 500);
      await app.sync(tab);
      await tab.getByText("同期できませんでした。").waitFor();
    },
  },
  {
    name: "outdated",
    show: async (tab, device) => {
      await failures.answerWith(device, API, 409);
      await app.sync(tab);
      await tab.getByText("新しいバージョンがあります。").waitFor();
    },
  },
];
