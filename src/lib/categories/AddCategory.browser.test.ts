import { beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { category } from "#shared/test/categories";
import { pressKeyWhileComposing } from "../../test/ime";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { categoryRoute } from "../nav/routes";
import AddCategory from "./AddCategory.svelte";

vi.mock("./categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("../nav/route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const nameInput = page.getByRole("textbox", { name: "カテゴリの名前" });

beforeEach(() => {
  resetRoute();
  resetCategories();
  // 本物と同じく、足したカテゴリを返す
  fakeCategories.add.mockImplementation((name: string) => category("new", name.trim()));
});

async function show() {
  const onclose = vi.fn();
  const onnavigate = vi.fn();
  await render(AddCategory, { onclose, onnavigate });
  return { onclose, onnavigate };
}

it("出したらすぐ書けるよう、入力欄を選ぶ", async () => {
  await show();
  await expect.element(nameInput).toHaveFocus();
});

it("Enter で足し、閉じてもらい、足したカテゴリの画面に移って、選んだことを知らせる", async () => {
  const { onclose, onnavigate } = await show();
  await userEvent.keyboard("買い物{Enter}");
  expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("買い物");
  expect(onclose).toHaveBeenCalledOnce();
  expect(fakeRoute.go).toHaveBeenCalledExactlyOnceWith(categoryRoute("new"));
  expect(onnavigate).toHaveBeenCalledOnce();
});

it("Esc でやめる(閉じてもらうだけで、足さず、画面も移らない)", async () => {
  const { onclose, onnavigate } = await show();
  await userEvent.keyboard("買い物{Escape}");
  expect(onclose).toHaveBeenCalledOnce();
  expect(fakeCategories.add).not.toHaveBeenCalled();
  expect(onnavigate).not.toHaveBeenCalled();
});

it("外を押して離れたときも、書いた名前があれば足す(打った名前が消えないように)", async () => {
  const { onclose } = await show();
  await userEvent.keyboard("買い物");
  await userEvent.click(document.body);
  expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("買い物");
  expect(onclose).toHaveBeenCalledOnce();
  expect(fakeRoute.go).toHaveBeenCalledOnce();
});

it("Enter で足した後に離れても、二重に足さない", async () => {
  const { onclose } = await show();
  await userEvent.keyboard("買い物{Enter}");
  await userEvent.click(document.body);
  expect(fakeCategories.add).toHaveBeenCalledOnce();
  expect(onclose).toHaveBeenCalledOnce();
});

it("Esc でやめた後に離れても、足さない", async () => {
  const { onclose } = await show();
  await userEvent.keyboard("買い物{Escape}");
  await userEvent.click(document.body);
  expect(fakeCategories.add).not.toHaveBeenCalled();
  expect(onclose).toHaveBeenCalledOnce();
});

it.each([
  ["空", ""],
  ["空白だけ", "   "],
])("名前が%sなら、足さずに閉じてもらう", async (_, name) => {
  const { onclose } = await show();
  await nameInput.fill(name);
  await userEvent.keyboard("{Enter}");
  expect(fakeCategories.add).not.toHaveBeenCalled();
  expect(fakeRoute.go).not.toHaveBeenCalled();
  expect(onclose).toHaveBeenCalledOnce();
});

it.each([
  ["空", ""],
  ["空白だけ", "   "],
])("名前が%sのまま離れても、足さずに閉じてもらう", async (_, name) => {
  const { onclose } = await show();
  await nameInput.fill(name);
  await userEvent.click(document.body);
  expect(fakeCategories.add).not.toHaveBeenCalled();
  expect(onclose).toHaveBeenCalledOnce();
});

it(`名前は ${MAX_CATEGORY_NAME_LENGTH} 文字より先は打てない`, async () => {
  await show();
  await expect.element(nameInput).toHaveAttribute("maxlength", String(MAX_CATEGORY_NAME_LENGTH));
  await userEvent.keyboard("あ".repeat(MAX_CATEGORY_NAME_LENGTH + 5));
  await expect.element(nameInput).toHaveValue("あ".repeat(MAX_CATEGORY_NAME_LENGTH));
});

it("変換中の Enter(変換の確定)では、足さず、閉じない", async () => {
  const { onclose } = await show();
  await pressKeyWhileComposing("かいもの", "Enter");
  expect(fakeCategories.add).not.toHaveBeenCalled();
  expect(onclose).not.toHaveBeenCalled();
});

it("変換中の Esc(変換の取り消し)では、やめない(閉じて、書いた名前が消えないように)", async () => {
  const { onclose } = await show();
  await pressKeyWhileComposing("かいもの", "Escape");
  expect(onclose).not.toHaveBeenCalled();
  await expect.element(nameInput).toHaveFocus();
});
