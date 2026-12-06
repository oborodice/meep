import { createRawSnippet } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { category } from "#shared/test/categories";
import { isOneLine } from "../../test/one-line";
import { fakeCategories, resetCategories } from "../../test/fake-categories.svelte";
import { TRASH, categoryRoute } from "./routes";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import AppShell from "./AppShell.svelte";
import { SIDEBAR_KEY } from "./sidebar-open";

// 本物は URL を書き換えるため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
vi.mock("../categories/categories.svelte", async () => ({
  categories: (await import("../../test/fake-categories.svelte")).fakeCategories,
}));
vi.mock("./route.svelte", async () => ({
  route: (await import("../../test/fake-route.svelte")).fakeRoute,
}));

const menuButton = page.getByRole("button", { name: "メニュー" });
// 閉じたサイドバーは見えなくなり、読み上げの対象からも外れる。閉じたことを確かめるため、見えないものも探す
const sidebar = page.getByRole("navigation", { name: "メモの一覧", includeHidden: true });
const title = page.getByRole("heading", { level: 1 });
const content = page.getByText("画面の中身");
const action = page.getByText("右の部品");

// 狭い画面(スマホ)と広い画面(PC)。境目は 768px
const NARROW = { width: 400, height: 800 };
const WIDE = { width: 1200, height: 800 };

function show() {
  return render(AppShell, {
    actions: createRawSnippet(() => ({ render: () => "<span>右の部品</span>" })),
    children: createRawSnippet(() => ({ render: () => "<p>画面の中身</p>" })),
  });
}

beforeEach(() => {
  resetRoute();
  resetCategories();
});

// 画面の大きさを、ほかのテストの既定(414×896)に戻す。測るテストが、変えた大きさで動かないように
afterEach(async () => {
  await page.viewport(414, 896);
});

it("上の列に、今の画面の名前と、右に置くものを出し、その下に画面の中身を出す", async () => {
  await show();
  await expect.element(title).toHaveTextContent("すべてのメモ");
  await expect.element(action).toBeVisible();
  await expect.element(content).toBeVisible();
  fakeRoute.current = TRASH;
  await expect.element(title).toHaveTextContent("ゴミ箱");
});

it("カテゴリの画面では、カテゴリの名前を出す(名前を変えたら変わる)", async () => {
  fakeCategories.list = [category("c1", "買い物")];
  fakeRoute.current = categoryRoute("c1");
  await show();
  await expect.element(title).toHaveTextContent("買い物");
  fakeCategories.list = [category("c1", "食べ物")];
  await expect.element(title).toHaveTextContent("食べ物");
});

it("ないカテゴリ(読み終える前・消された)の画面では、名前を空にする", async () => {
  fakeRoute.current = categoryRoute("none");
  await show();
  await expect.element(title).toHaveTextContent("");
});

it("長い名前は1行で切り、マウスを乗せると全体が出る(title)。右に置くものは押し縮めない", async () => {
  await page.viewport(NARROW.width, NARROW.height);
  const long = "とても長いカテゴリの名前".repeat(4);
  fakeCategories.list = [category("c1", long)];
  fakeRoute.current = categoryRoute("c1");
  await show();
  await expect.element(title).toHaveAttribute("title", long);
  const heading = title.element();
  expect(heading.scrollWidth).toBeGreaterThan(heading.clientWidth);
  // 右に置くものは押し縮められず(文字が折れず、1行のまま)、画面の中に収まったまま
  const right = action.element();
  expect(right.getBoundingClientRect().right).toBeLessThanOrEqual(NARROW.width);
  expect(right.scrollWidth).toBeLessThanOrEqual(right.clientWidth);
  expect(isOneLine(right)).toBe(true);
});

describe("狭い画面", () => {
  beforeEach(async () => {
    await page.viewport(NARROW.width, NARROW.height);
  });

  it("サイドバーは閉じて始め、メニューで引き出し、外を押すと閉じる", async () => {
    await show();
    await expect.element(sidebar).not.toBeVisible();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
    await page.getByLabelText("メニューを閉じる").click({ position: { x: 380, y: 400 } });
    await expect.element(sidebar).not.toBeVisible();
  });

  it("引き出しても上の列の下から出し(一番上の項目を上の列の裏に隠さない)、同じメニューのボタンで閉じられる", async () => {
    await show();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    const header = menuButton.element().closest("header");
    if (!header) throw new Error("The menu button is not in the header");
    expect(sidebar.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
      header.getBoundingClientRect().bottom,
    );
    await menuButton.click();
    await expect.element(sidebar).not.toBeVisible();
  });

  it("画面を選んだら、引き出したサイドバーを閉じる", async () => {
    await show();
    await menuButton.click();
    await page.getByRole("link", { name: "ゴミ箱" }).click();
    await expect.element(sidebar).not.toBeVisible();
  });

  it("広い画面で閉じていても、閉じて始める(広い画面の状態は使わない)", async () => {
    localStorage.setItem(SIDEBAR_KEY, "1");
    await show();
    await expect.element(sidebar).not.toBeVisible();
  });
});

describe("広い画面", () => {
  beforeEach(async () => {
    await page.viewport(WIDE.width, WIDE.height);
  });

  it("メニューのボタンは、サイドバーのすぐ上にある(押す所と開く所を離さない)", async () => {
    await show();
    await expect.element(sidebar).toBeVisible();
    const button = menuButton.element().getBoundingClientRect();
    const side = sidebar.element().getBoundingClientRect();
    expect(button.left).toBeGreaterThanOrEqual(side.left);
    expect(button.right).toBeLessThanOrEqual(side.right);
    expect(button.bottom).toBeLessThanOrEqual(side.top);
  });

  it("サイドバーは開いて始め、中身と横に並べる", async () => {
    await show();
    await expect.element(sidebar).toBeVisible();
    await expect.element(content).toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "true");
  });

  it("メニューで閉じるとすっかり隠し、閉じたことを覚える。開き直すと忘れる", async () => {
    await show();
    await menuButton.click();
    await expect.element(sidebar).not.toBeVisible();
    await expect.element(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem(SIDEBAR_KEY)).not.toBeNull();
    await menuButton.click();
    await expect.element(sidebar).toBeVisible();
    expect(localStorage.getItem(SIDEBAR_KEY)).toBeNull();
  });

  it("閉じたことを覚えていたら、閉じて始める", async () => {
    localStorage.setItem(SIDEBAR_KEY, "1");
    await show();
    await expect.element(sidebar).not.toBeVisible();
  });
});
