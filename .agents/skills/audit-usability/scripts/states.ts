// tour.ts で巡る状態: 監査のたびに、同じ手順で行けるもの。それ以外の行き方は ../SKILL.md
import type { BrowserContext, Locator, Page } from "playwright";
import * as app from "../../audit/scripts/app.ts";
import * as failures from "../../audit/scripts/failures.ts";
import * as files from "../../audit/scripts/files.ts";

export interface State {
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
const LONG_TEXT = `会議の記録\n${"決まったことと、次までにすることを書く。".repeat(40)}`;
const WITH_IMAGES = "写真を付けたメモ";
const API = "**/api/app/**";
const MEMOS = "**/api/app/memos/*";
const IMAGES = "**/api/app/images/**";
const SIGN_IN = "**/auth/sign-in";

const composer = (tab: Page) => tab.locator("form:has(textarea)");
const nameField = (tab: Page) => tab.getByLabel("カテゴリの名前");
const dialog = (tab: Page) => tab.locator("dialog[open]");
const press = (place: Page | Locator, name: string | RegExp) =>
  place.getByRole("button", { name, exact: true }).first().click();
const cardOf = (tab: Page, text: string) =>
  tab
    .locator("article")
    .filter({ has: tab.getByRole("button", { name: text }) })
    .first();

async function select(tab: Page, text: string): Promise<Locator> {
  const card = cardOf(tab, text);
  await app.cards(card).click();
  return card;
}

async function openSettings(tab: Page): Promise<Locator> {
  const settings = tab.getByRole("group", { name: "設定" });
  await press(tab, "設定");
  await settings.waitFor();
  return settings;
}
async function askSignOut(tab: Page): Promise<void> {
  await press(await openSettings(tab), "サインアウト");
  await dialog(tab).waitFor();
}
async function openViewer(tab: Page): Promise<void> {
  await tab
    .getByRole("button", { name: /の画像2を拡大表示$/ })
    .first()
    .click();
  await dialog(tab).locator("img").first().waitFor();
}

// 決まった中身を入れる。画像とカテゴリは、画面からしか入れられない
export async function fill(tab: Page): Promise<void> {
  await app.sendMemos(
    tab,
    Array.from({ length: 8 }, (_, i) => ({ body: `短いメモ${i + 1}\n2行目` })),
  );
  await app.sendMemos(tab, [
    { body: "捨てたメモ", trashedAt: Date.now() },
    { body: LONG_TEXT, trashedAt: Date.now() },
  ]);
  for (const name of [EMPTY_NAME, LONG_NAME]) await app.addCategory(tab, name);
  await app.write(tab, "カテゴリに入れたメモ");
  await app.goTo(tab, "全てのメモ");
  for (const body of [LONG_TEXT, `リンクのあるメモ\n${LINK}`]) await app.write(tab, body);
  await files.attach(composer(tab), [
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

export const STATES: State[] = [
  { name: "sign-in", signedOut: true, show: (tab) => tab.getByLabel("パスフレーズ").waitFor() },
  {
    name: "sign-in-wrong",
    signedOut: true,
    before: (device) => failures.answerWith(device, SIGN_IN, 401),
    show: async (tab) => {
      await tab.getByLabel("パスフレーズ").fill("違う");
      await press(tab, "サインイン");
      await tab.getByRole("alert").getByText("パスフレーズが違います。").waitFor();
    },
  },
  {
    name: "sign-in-locked",
    signedOut: true,
    before: (device) => failures.answerWith(device, SIGN_IN, 429, { "retry-after": "600" }),
    show: async (tab) => {
      await tab.getByLabel("パスフレーズ").fill("違う");
      await press(tab, "サインイン");
      await tab.getByText("10分ほど").waitFor();
    },
  },
  {
    name: "sign-in-waiting",
    signedOut: true,
    before: (device) => failures.holdAnswers(device, SIGN_IN),
    show: async (tab) => {
      await tab.getByLabel("パスフレーズ").fill("local");
      await press(tab, "サインイン");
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
    name: "no-memos",
    empty: true,
    show: (tab) => tab.getByText("メモはまだありません。").waitFor(),
  },
  { name: "trash-empty", empty: true, show: (tab) => app.goTo(tab, "ゴミ箱") },
  { name: "memos", show: (tab) => cardOf(tab, WITH_IMAGES).waitFor() },
  {
    name: "composer-filled",
    show: async (tab) => {
      await files.attach(composer(tab), [
        await files.drawImage(tab, 800, 800, { color: "white" }),
        await files.drawImage(tab, 800, 800, { color: "black" }),
      ]);
      await tab.getByLabel("メモを入力").fill(`${LONG_TEXT}\n${LINK}`);
      await composer(tab).getByRole("button", { name: "画像2を削除" }).waitFor();
    },
  },
  {
    name: "composer-errors",
    show: async (tab) => {
      await tab.getByLabel("メモを入力").fill("あ".repeat(100_001));
      await files.attach(composer(tab), ["package.json"]);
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
      const card = cardOf(tab, "会議の記録");
      await press(card, /を全て表示$/);
      await card.getByRole("button", { name: /を折りたたむ$/ }).scrollIntoViewIfNeeded();
    },
  },
  {
    name: "undo-notice",
    show: async (tab) => {
      await app.write(tab, "捨てるメモ");
      await press(tab, "「捨てるメモ」を削除");
      await tab.getByRole("button", { name: "元に戻す" }).waitFor();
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
      await press(await app.openMenu(tab), "カテゴリを追加");
      await nameField(tab).waitFor();
    },
  },
  {
    name: "category-renaming",
    show: async (tab) => {
      const menu = await app.openMenu(tab);
      const rename = menu.getByRole("button", { name: `「${LONG_NAME}」の名前を変更` });
      await rename.hover();
      await rename.click();
      await nameField(tab).waitFor();
    },
  },
  {
    name: "category-deleting",
    show: async (tab) => {
      const menu = await app.openMenu(tab);
      const remove = menu.getByRole("button", { name: `「${LONG_NAME}」を削除` });
      await remove.hover();
      await remove.click();
      await dialog(tab).waitFor();
    },
  },
  { name: "settings", show: openSettings },
  { name: "sign-out", show: askSignOut },
  {
    name: "sign-out-unsent",
    show: async (tab, device) => {
      await failures.answerWith(device, MEMOS, 500);
      await app.write(tab, "送れないメモ");
      await askSignOut(tab);
      await press(dialog(tab), "サインアウト");
      await tab.getByText("元に戻せません。").waitFor();
    },
  },
  { name: "trash", show: (tab) => app.goTo(tab, "ゴミ箱") },
  {
    name: "deleting-forever",
    show: async (tab) => {
      await app.goTo(tab, "ゴミ箱");
      await press(tab, "「捨てたメモ」を完全削除");
      await dialog(tab).waitFor();
    },
  },
  { name: "viewer", show: openViewer },
  {
    name: "viewer-unreadable",
    before: (device) => failures.answerWith(device, IMAGES, 500),
    show: async (tab) => {
      await tab
        .getByRole("button", { name: /の画像1を拡大表示$/ })
        .first()
        .click();
      await dialog(tab).getByText("画像を読み込めませんでした").waitFor();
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
