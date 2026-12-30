import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { memo } from "#shared/test/memo";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { fakeMemos, resetMemos } from "../../test/fake-memos.svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { tooltipText } from "../../test/tooltip";
import { ALL, categoryRoute } from "../nav/routes";
import CategoryActions from "./CategoryActions.svelte";
import Announcer from "../ui/Announcer.svelte";
import { expectAnnounced } from "../../test/announced";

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
const removeDialog = page.getByRole("dialog", { name: /を削除します/ });

const onrename = vi.fn();

beforeEach(async () => {
  resetCategories();
  resetMemos();
  resetRoute();
  // 行に出すカテゴリは、今あるカテゴリ(中のメモを数えるのに使う)
  fakeCategories.list = [SHOPPING];
  onrename.mockReset();
  await render(CategoryActions, { category: SHOPPING, onrename, onremove: vi.fn() });
});

it("吹き出しは、操作の名前だけ(どのカテゴリかは、行を見て分かるため)", async () => {
  expect(await tooltipText(askRenameButton)).toBe("名前を変更");
  expect(await tooltipText(askRemoveButton)).toBe("削除");
});

it("鉛筆を押すと、名前を変えたいと行に知らせる(行が、その場で入力欄に変わる。確かめの画面は出さない)", async () => {
  await askRenameButton.click();
  expect(onrename).toHaveBeenCalledOnce();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
});

describe("削除", () => {
  // 確かめの画面の名前(= 確かめる文言)。中のメモがどうなるか(contents)だけが変わる
  const question = (contents: string) =>
    page.getByRole("dialog", {
      name: `「買い物」を削除します。${contents}カテゴリは元に戻せません。`,
    });

  it.each([
    ["1件も届いていなくても", []],
    ["一部が届いていても", [memo("a", "a", { categoryId: "c1" })]],
  ])(
    "サーバのメモを一度も受け取り終えていない間は、%s、数も、ないことも伝えない(届いていないメモも、サーバでゴミ箱に移るため)",
    async (_, list) => {
      Object.assign(fakeMemos, { received: false, list });
      await askRemoveButton.click();
      await expect.element(question("中のメモはゴミ箱に移動します。")).toBeVisible();
    },
  );

  it("端末から読み終えていない間も、数も、ないことも伝えない", async () => {
    fakeMemos.loaded = false;
    await askRemoveButton.click();
    await expect.element(question("中のメモはゴミ箱に移動します。")).toBeVisible();
  });

  it("確かめている間に、受け取り終えた・メモが届いたら、今の数を伝える(届いたメモも、ゴミ箱に移るため)", async () => {
    fakeMemos.received = false;
    await askRemoveButton.click();
    await expect.element(question("中のメモはゴミ箱に移動します。")).toBeVisible();
    fakeMemos.received = true;
    await expect.element(question("中のメモはありません。")).toBeVisible();
    fakeMemos.list = [memo("a", "a", { categoryId: "c1" })];
    await expect.element(question("中のメモ1件はゴミ箱に移動します。")).toBeVisible();
  });

  it("中のメモの数を添えて、ゴミ箱に移ることと、カテゴリは元に戻せないことを伝える", async () => {
    fakeMemos.list = [
      memo("a", "a", { categoryId: "c1" }),
      memo("b", "b", { categoryId: "c2" }),
      memo("c", "c", { categoryId: "c1" }),
    ];
    await askRemoveButton.click();
    await expect.element(question("中のメモ2件はゴミ箱に移動します。")).toBeVisible();
  });

  it("中にメモがなければ、ないことと、カテゴリは元に戻せないことを伝える", async () => {
    await askRemoveButton.click();
    await expect.element(question("中のメモはありません。")).toBeVisible();
  });

  it("開いたときは「キャンセル」を選んでおく(うっかり消さないように)", async () => {
    await askRemoveButton.click();
    await expect.element(removeDialog.getByRole("button", { name: "キャンセル" })).toHaveFocus();
  });

  it("開いているカテゴリを消したら、全てのメモに移る(履歴には積まない)", async () => {
    fakeRoute.current = categoryRoute("c1");
    await askRemoveButton.click();
    await removeDialog.getByRole("button", { name: "削除" }).click();
    expect(fakeCategories.remove).toHaveBeenCalledExactlyOnceWith("c1");
    expect(fakeRoute.replace).toHaveBeenCalledExactlyOnceWith(ALL);
    expect(fakeRoute.go).not.toHaveBeenCalled();
    await expect.element(removeDialog).not.toBeInTheDocument();
  });

  it("消したら、読み上げに伝える(行が消えて隣を選ぶだけでは、消えたか分からないため)。続けて消しても、また伝える", async () => {
    await render(Announcer);
    const removed = async () => {
      await askRemoveButton.click();
      await removeDialog.getByRole("button", { name: "削除" }).click();
    };
    await expectAnnounced("カテゴリを削除しました。", removed);
    await expectAnnounced("カテゴリを削除しました。", removed);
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
