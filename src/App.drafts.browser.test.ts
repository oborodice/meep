// 書く欄の書きかけが、画面を移っても残ること。書きかけの置き場所(drafts.svelte.ts)は本物を使う
// (ほかの画面のテスト(App.browser.test.ts)は、テスト同士で書きかけが混ざらないよう、偽物を使う)
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import App from "./App.svelte";
import { MOVED_MESSAGE } from "./lib/categories/deleted-elsewhere";
import { drafts } from "./lib/memos/drafts.svelte";
import { categoryRoute } from "./lib/nav/routes";
import { fakeCategories, resetCategories } from "./test/fake-categories.svelte";
import { fakeMemos, resetMemos } from "./test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "./test/fake-route.svelte";
import { resetSession } from "./test/fake-session.svelte";
import { resetSyncStatus } from "./test/fake-sync-status.svelte";
import { png } from "./test/images";
import { pickFiles } from "./test/pick-files";
import { WIDE, setViewport } from "./test/viewport";
import { REAL_RESIZE_WAIT } from "./test/wait";

// vi.mock はファイルの頭に移されて先に動き、上で読み込んだものはまだ使えないため、中で読み込む
vi.mock("./lib/categories/categories.svelte", async () => ({
  categories: (await import("./test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("./lib/auth/session.svelte", async () => ({
  session: (await import("./test/fake-session.svelte")).fakeSession,
}));
vi.mock("./lib/memos/memos.svelte", async () => ({
  memos: (await import("./test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("./lib/sync/sync-status.svelte", async () => ({
  syncStatus: (await import("./test/fake-sync-status.svelte")).fakeSyncStatus,
}));
vi.mock("./lib/sync/sync", () => ({ resumeSync: vi.fn(), syncNow: vi.fn() }));
vi.mock("./lib/auth/sign-out", () => ({ signOut: vi.fn() }));
vi.mock("./lib/nav/route.svelte", async () => ({
  route: (await import("./test/fake-route.svelte")).fakeRoute,
}));
// 端末には何も残っておらず、書いても残さない(残した書きかけを引き取ることは、src/lib/memos/drafts.integration.test.ts で確かめている)
vi.mock(
  "#shared/db",
  () =>
    ({
      isClosed: () => false,
      getDrafts: async () => [],
      putDraft: async () => true,
      deleteDraft: async () => true,
    }) satisfies Partial<typeof import("#shared/db")>,
);

const memoInput = page.getByRole("textbox", { name: "メモを入力" });
const heading = page.getByRole("heading", { level: 1 });
const thumbnails = page.getByRole("list", { name: "添付する画像" }).getByRole("img");
const moved = page.getByRole("status").getByText(MOVED_MESSAGE);

beforeEach(async () => {
  resetSession();
  resetRoute();
  resetMemos();
  resetCategories();
  resetSyncStatus();
  await setViewport(WIDE);
  fakeCategories.list = [category("c1", "買い物"), category("c2", "仕事")];
  fakeRoute.go.mockImplementation((to) => (fakeRoute.current = to));
  fakeRoute.replace.mockImplementation((to) => (fakeRoute.current = to));
});

// 書きかけを空にする(カテゴリがなければ、どの画面の書きかけも、全てのメモに出る)。1つのテストが残すのは、2つまで
afterEach(() => {
  resetCategories();
  for (let i = 0; i < 2; i++) {
    const draft = drafts.open(null);
    drafts.added(draft);
    drafts.close(draft, () => {});
  }
  if (!drafts.open(null).blank) throw new Error("A half-written memo is left for the next test");
});

async function go(name: string) {
  await page.getByRole("link", { name, exact: true }).click();
  await expect.element(heading).toHaveTextContent(name);
}

// 本文と画像1枚を書く
async function write(body: string) {
  await memoInput.fill(body);
  await userEvent.upload(page.getByLabelText("添付する画像のファイル"), [await png("a.png")]);
  await expect.poll(() => thumbnails.all().length, REAL_RESIZE_WAIT).toBe(1);
}

it.each(["ゴミ箱", "買い物"])(
  "%sを開いて戻ると、書きかけの本文と画像が残っている",
  async (other) => {
    await render(App);
    await write("書きかけ");
    await go(other);
    if (other === "買い物") {
      await expect.element(memoInput).toHaveValue("");
      expect(thumbnails.all()).toHaveLength(0);
    }
    await go("全てのメモ");
    await expect.element(memoInput).toHaveValue("書きかけ");
    expect(thumbnails.all()).toHaveLength(1);
  },
);

it("見ているカテゴリをほかで消されたら、書きかけの本文・画像を全てのメモの書く欄に出し、訳を読み上げ、入力欄を選ぶ", async () => {
  fakeRoute.current = categoryRoute("c1");
  await render(App);
  await write("書きかけ");
  await memoInput.click();
  fakeCategories.list = [category("c2", "仕事")];
  await expect.element(heading).toHaveTextContent("全てのメモ");
  await expect.element(memoInput).toHaveValue("書きかけ");
  expect(thumbnails.all()).toHaveLength(1);
  await expect.element(moved).toBeInTheDocument();
  await expect.element(memoInput).toHaveFocus();
});

it.each(["", "書きかけ"])(
  "ファイルを選ぶ画面を開いている間に、見ているカテゴリをほかで消されても、選んだ画像を全てのメモの書く欄に付ける(本文「%s」)",
  async (body) => {
    fakeRoute.current = categoryRoute("c1");
    await render(App);
    await memoInput.fill(body);
    const picker = page.getByLabelText("添付する画像のファイル").element() as HTMLInputElement;
    fakeCategories.list = [category("c2", "仕事")];
    await expect.element(heading).toHaveTextContent("全てのメモ");
    pickFiles(picker, [await png("a.png")]);
    await expect.poll(() => thumbnails.all().length, REAL_RESIZE_WAIT).toBe(1);
    await expect.element(memoInput).toHaveValue(body);
  },
);

it("ファイルを選ぶ画面を開いている間に、書く欄のない画面に移っていても、選んだ画像は、そのカテゴリに戻ったときの書く欄に付いている", async () => {
  fakeRoute.current = categoryRoute("c1");
  await render(App);
  await memoInput.fill("");
  const picker = page.getByLabelText("添付する画像のファイル").element() as HTMLInputElement;
  await go("ゴミ箱");
  pickFiles(picker, [await png("a.png")]);
  await go("買い物");
  await expect.poll(() => thumbnails.all().length, REAL_RESIZE_WAIT).toBe(1);
});

it("追加してすぐ画面を移った後に、画像を端末に保存できなかったと分かったら、閉じるまで画面の下に出す", async () => {
  await render(App);
  await write("");
  await page.getByRole("button", { name: "追加" }).click();
  const [, , images, options] = fakeMemos.add.mock.lastCall!;
  await go("ゴミ箱");
  options.onUnsaved(images);
  await expect
    .element(page.getByText(/^追加したメモに添付できなかった画像があります。a\.png: 端末に保存/))
    .toBeVisible();
  await page.getByRole("button", { name: "閉じる" }).click();
});

it("カテゴリの書きかけを書いている途中にほかで消されたら、全てのメモに後から書いたものがあっても、書いていた方を出す(続けて打ったものが、ほかに入らないように)", async () => {
  await render(App);
  await go("買い物");
  await memoInput.fill("書いている途中");
  await go("全てのメモ");
  await memoInput.fill("後から書いた");
  await go("買い物");
  await memoInput.click();
  fakeCategories.list = [category("c2", "仕事")];
  await expect.element(heading).toHaveTextContent("全てのメモ");
  await expect.element(memoInput).toHaveValue("書いている途中");
  await expect.element(memoInput).toHaveFocus();
});

// カテゴリを、サイドバーから自分で消す
async function deleteCategory(name: string) {
  fakeCategories.remove.mockImplementation((id: string) => {
    fakeCategories.list = fakeCategories.list.filter((item) => item.id !== id);
  });
  await userEvent.click(page.getByRole("button", { name: `「${name}」を削除` }), { force: true });
  await page
    .getByRole("dialog", { name: /を削除します/ })
    .getByRole("button", { name: "削除" })
    .click();
}

it("付けられなかった画像の知らせだけがあるカテゴリを自分で消しても、全てのメモの書く欄で書け、画面を移っても残る", async () => {
  fakeRoute.current = categoryRoute("c1");
  await render(App);
  const broken = new File(["x"], "broken.png", { type: "image/png" });
  await userEvent.upload(page.getByLabelText("添付する画像のファイル"), [broken]);
  const error = page.getByText(/^broken\.png/);
  await expect.element(error).toBeInTheDocument();
  await deleteCategory("買い物");
  await expect.element(heading).toHaveTextContent("全てのメモ");
  await expect.element(error).toBeInTheDocument();
  await write("書きかけ");
  await go("仕事");
  await go("全てのメモ");
  await expect.element(memoInput).toHaveValue("書きかけ");
  expect(thumbnails.all()).toHaveLength(1);
});

it("自分で消したときも、書きかけは全てのメモの書く欄に出す。訳は読まない(画面の名前を読む)", async () => {
  fakeRoute.current = categoryRoute("c1");
  await render(App);
  await memoInput.fill("書きかけ");
  await deleteCategory("買い物");
  // 消したことと画面の名前は、別の囲みで、どちらも読む
  await expect.element(page.getByRole("status").getByText("全てのメモ")).toBeInTheDocument();
  await expect
    .element(page.getByRole("status").getByText("カテゴリを削除しました。"))
    .toBeInTheDocument();
  await expect.element(memoInput).toHaveValue("書きかけ");
  await expect.element(moved).not.toBeInTheDocument();
});
