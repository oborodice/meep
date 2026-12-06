import { createRawSnippet } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { fakeRoute, resetRoute } from "../../test/fake-route.svelte";
import AppShell from "./AppShell.svelte";
import { SIDEBAR_KEY } from "./sidebar-open";

// 本物は URL を書き換えるため、置き換える。vi.mock はファイルの頭に移されて先に動くため、中で読み込む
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
  fakeRoute.current = "trash";
  await expect.element(title).toHaveTextContent("ゴミ箱");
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
