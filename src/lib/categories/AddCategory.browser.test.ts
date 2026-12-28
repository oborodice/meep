import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import { categoryRoute } from "../nav/routes";
import AddCategory from "./AddCategory.svelte";
import Announcer from "../ui/Announcer.svelte";
import { quietPeriod } from "../../test/wait";
import { expectAnnounced } from "../../test/announced";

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
  const onfinish = vi.fn();
  const onnavigate = vi.fn();
  await render(AddCategory, { onfinish, onnavigate });
  return { onfinish, onnavigate };
}

// 入力欄の動き(キー・離れたとき・空・変換中)は CategoryNameInput のテスト。ここは、終えたときに足すかと、画面の移り方

it("Enter で足し、足したカテゴリの ID とキーで終えたことを渡して閉じてもらい、その画面に移って、選んだことを知らせる", async () => {
  const { onfinish, onnavigate } = await show();
  await expect.element(nameInput).toHaveFocus();
  await userEvent.keyboard("買い物{Enter}");
  expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("買い物");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith("new", true);
  expect(fakeRoute.go).toHaveBeenCalledExactlyOnceWith(categoryRoute("new"));
  expect(onnavigate).toHaveBeenCalledOnce();
});

it.each([
  ["Esc でやめた", "買い物{Escape}"],
  ["空のまま終えた", "{Enter}"],
])(
  "%sら、閉じてもらうだけで(足したカテゴリはないと渡す)、足さず、画面も移らない",
  async (_, keys) => {
    const { onfinish, onnavigate } = await show();
    await userEvent.keyboard(keys);
    expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, true);
    expect(fakeCategories.add).not.toHaveBeenCalled();
    expect(fakeRoute.go).not.toHaveBeenCalled();
    expect(onnavigate).not.toHaveBeenCalled();
  },
);

it("外を押して離れて終えたら、足すが画面は移らず、キーで終えていないと渡す(選んでいる場所は、押した所のまま)", async () => {
  const { onfinish, onnavigate } = await show();
  await userEvent.keyboard("買い物");
  nameInput.element().blur();
  expect(fakeCategories.add).toHaveBeenCalledExactlyOnceWith("買い物");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith("new", false);
  expect(fakeRoute.go).not.toHaveBeenCalled();
  expect(onnavigate).not.toHaveBeenCalled();
});

it("名前が認められず足せなかったら、足したカテゴリはないと渡し、画面も移らない", async () => {
  fakeCategories.add.mockReturnValue(undefined);
  const { onfinish, onnavigate } = await show();
  await userEvent.keyboard("買い物{Enter}");
  expect(onfinish).toHaveBeenCalledExactlyOnceWith(null, true);
  expect(fakeRoute.go).not.toHaveBeenCalled();
  expect(onnavigate).not.toHaveBeenCalled();
});

describe("読み上げに伝えること", () => {
  const announced = page.getByRole("status").filter({ hasText: /\S/ });

  it("離れて足したら、足したことを伝える(離れた先を読むだけでは、分からないため)", async () => {
    await render(Announcer);
    await show();
    await userEvent.keyboard("買い物");
    await expectAnnounced("カテゴリを追加しました。", async () => nameInput.element().blur());
  });

  it.each([
    ["Enter で足したら(移った画面の名前を読むため)", "買い物{Enter}"],
    ["空のまま離れたら", "{Tab}"],
  ])("%s、伝えない", async (_, keys) => {
    await render(Announcer);
    const { onfinish } = await show();
    await userEvent.keyboard(keys);
    expect(onfinish).toHaveBeenCalledOnce();
    await quietPeriod();
    // 待つと、伝えても、出しておく時間が過ぎて消えるため、その場で見る
    expect(announced.query()).toBeNull();
  });
});
