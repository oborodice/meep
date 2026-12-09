import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { category } from "#shared/test/categories";
import { memo } from "#shared/test/memo";
import { pressKeyWhileComposing } from "../../test/ime";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { ALL, categoryRoute } from "../nav/routes";
import CategoryActions from "./CategoryActions.svelte";

// vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("./categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("../memos/memos.svelte", async () => ({
  memos: (await import("../../test/fake-memos.svelte")).fakeMemos,
}));
vi.mock("../nav/route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const SHOPPING = category("c1", "買い物");

// 行ごとにあるため、ボタンの名前にカテゴリの名前を入れている
const askRenameButton = page.getByRole("button", { name: "「買い物」の名前を変更" });
const askRemoveButton = page.getByRole("button", { name: "「買い物」を削除" });

// 確かめの画面は、名前(読み上げで最初に読まれる言葉)で探す
const renameDialog = page.getByRole("dialog", { name: "カテゴリの名前を変更" });
const nameInput = renameDialog.getByRole("textbox", { name: "カテゴリの名前" });
const renameButton = renameDialog.getByRole("button", { name: "変更" });
const removeDialog = page.getByRole("dialog", { name: /を削除します/ });

beforeEach(async () => {
  resetCategories();
  resetMemos();
  resetRoute();
  // 行に出すカテゴリは、今あるカテゴリ(中のメモを数えるのに使う)
  fakeCategories.list = [SHOPPING];
  await render(CategoryActions, { category: SHOPPING });
});

describe("名前の変更", () => {
  it("開くと、今の名前を入れた入力欄を選んでおく", async () => {
    await askRenameButton.click();
    await expect.element(nameInput).toHaveValue("買い物");
    await expect.element(nameInput).toHaveFocus();
  });

  it.each([
    ["Enter", () => userEvent.keyboard("{Enter}")],
    ["「変更」", () => renameButton.click()],
  ])("%sで名前を変えて閉じる", async (_, submit) => {
    await askRenameButton.click();
    await nameInput.fill("食べ物");
    await submit();
    expect(fakeCategories.rename).toHaveBeenCalledExactlyOnceWith("c1", "食べ物");
    await expect.element(renameDialog).not.toBeInTheDocument();
  });

  it.each([
    ["空", ""],
    ["空白だけ", "   "],
  ])(
    "名前が%sなら、「変更」を押せず、Enter でも変えない(閉じずに直せるように)",
    async (_, name) => {
      await askRenameButton.click();
      await nameInput.fill(name);
      await expect.element(renameButton).toBeDisabled();
      await userEvent.keyboard("{Enter}");
      expect(fakeCategories.rename).not.toHaveBeenCalled();
      await expect.element(renameDialog).toBeVisible();
    },
  );

  it.each([
    ["Esc", () => userEvent.keyboard("{Escape}")],
    ["「キャンセル」", () => renameDialog.getByRole("button", { name: "キャンセル" }).click()],
  ])("%sで、変えずに閉じる", async (_, cancel) => {
    await askRenameButton.click();
    await nameInput.fill("食べ物");
    await cancel();
    expect(fakeCategories.rename).not.toHaveBeenCalled();
    await expect.element(renameDialog).not.toBeInTheDocument();
  });

  it("開き直すと、書きかけではなく、今の名前を入れておく", async () => {
    await askRenameButton.click();
    await nameInput.fill("書きかけ");
    await userEvent.keyboard("{Escape}");
    await askRenameButton.click();
    await expect.element(nameInput).toHaveValue("買い物");
  });

  it(`名前は ${MAX_CATEGORY_NAME_LENGTH} 文字より先は打てない`, async () => {
    await askRenameButton.click();
    await expect.element(nameInput).toHaveAttribute("maxlength", String(MAX_CATEGORY_NAME_LENGTH));
  });

  it("変換中の Enter(変換の確定)では、変えない", async () => {
    await askRenameButton.click();
    await nameInput.fill("");
    await pressKeyWhileComposing("たべもの", "Enter");
    expect(fakeCategories.rename).not.toHaveBeenCalled();
    await expect.element(renameDialog).toBeVisible();
  });
});

describe("削除", () => {
  it("中のメモの数を添えて、ゴミ箱に移ることを伝える", async () => {
    fakeMemos.list = [
      memo("a", "a", { categoryId: "c1" }),
      memo("b", "b", { categoryId: "c2" }),
      memo("c", "c", { categoryId: "c1" }),
    ];
    await askRemoveButton.click();
    await expect
      .element(
        page.getByRole("dialog", { name: "「買い物」を削除します。中のメモ2件はゴミ箱に移ります" }),
      )
      .toBeVisible();
  });

  it("中にメモがなければ、ないと伝える", async () => {
    await askRemoveButton.click();
    await expect
      .element(page.getByRole("dialog", { name: "「買い物」を削除します。中のメモはありません" }))
      .toBeVisible();
  });

  it("開いたときは「キャンセル」を選んでおく(うっかり消さないように)", async () => {
    await askRemoveButton.click();
    await expect.element(removeDialog.getByRole("button", { name: "キャンセル" })).toHaveFocus();
  });

  it("開いているカテゴリを消したら、すべてのメモに移る(履歴には積まない)", async () => {
    fakeRoute.current = categoryRoute("c1");
    await askRemoveButton.click();
    await removeDialog.getByRole("button", { name: "削除" }).click();
    expect(fakeCategories.remove).toHaveBeenCalledExactlyOnceWith("c1");
    expect(fakeRoute.replace).toHaveBeenCalledExactlyOnceWith(ALL);
    expect(fakeRoute.go).not.toHaveBeenCalled();
    await expect.element(removeDialog).not.toBeInTheDocument();
  });

  it("ほかの画面から消したときは、今の画面のまま", async () => {
    fakeRoute.current = categoryRoute("c2");
    await askRemoveButton.click();
    await removeDialog.getByRole("button", { name: "削除" }).click();
    expect(fakeCategories.remove).toHaveBeenCalledExactlyOnceWith("c1");
    expect(fakeRoute.replace).not.toHaveBeenCalled();
    expect(fakeRoute.go).not.toHaveBeenCalled();
  });

  it.each([
    ["Esc", () => userEvent.keyboard("{Escape}")],
    ["「キャンセル」", () => removeDialog.getByRole("button", { name: "キャンセル" }).click()],
  ])("%sで、消さずに閉じる", async (_, cancel) => {
    await askRemoveButton.click();
    await cancel();
    expect(fakeCategories.remove).not.toHaveBeenCalled();
    expect(fakeRoute.replace).not.toHaveBeenCalled();
    await expect.element(removeDialog).not.toBeInTheDocument();
  });
});
