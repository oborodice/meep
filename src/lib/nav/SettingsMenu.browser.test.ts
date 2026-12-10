import { createRawSnippet } from "svelte";
import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import SettingsMenu from "./SettingsMenu.svelte";

const gear = page.getByRole("button", { name: "設定" });
const inside = page.getByRole("button", { name: "中の項目" });
const outside = page.getByRole("button", { name: "外" });

// メニューが開いているか(閉じた中身は、名前で探せないため、メニューそのものを見る)
function isOpen(): boolean {
  return document.querySelector("[popover]")!.matches(":popover-open");
}

// 右の端に置いた歯車と、メニューの外の場所を出す(本物と同じく、歯車を右端に置く)
async function show() {
  const children = createRawSnippet(() => ({
    render: () => `<button type="button">中の項目</button>`,
  }));
  const { container } = await render(SettingsMenu, { children });
  container.classList.add("flex", "justify-end", "p-2");
  container.insertAdjacentHTML(
    "afterbegin",
    `<button type="button" class="fixed bottom-2 left-2">外</button>`,
  );
}

// 開くときの動き(daisyUI。少し縮めた所から広げる)が終わるのを待つ。終わる前は、大きさが本物より小さい
function opened(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 300));
}

it("歯車は、読み上げとマウスを重ねたときに「設定」と伝える", async () => {
  await show();
  await expect.element(gear).toHaveAttribute("title", "設定");
});

it("閉じて始め、歯車を押すと中身を出す", async () => {
  await show();
  expect(isOpen()).toBe(false);
  await gear.click();
  await expect.element(inside).toBeVisible();
});

it("もう一度押す・Esc・外を押すと閉じる", async () => {
  await show();
  await gear.click();
  await gear.click();
  expect(isOpen()).toBe(false);

  await gear.click();
  await userEvent.keyboard("{Escape}");
  expect(isOpen()).toBe(false);

  await gear.click();
  await outside.click();
  expect(isOpen()).toBe(false);
});

it("中を押しても閉じない(テーマを選び直す・ログアウトを確かめる間、開いたままにする)", async () => {
  await show();
  await gear.click();
  await inside.click();
  await expect.element(inside).toBeVisible();
});

it("歯車のすぐ下に、右の端をそろえて出す(画面の右端からはみ出さない)", async () => {
  await show();
  await gear.click();
  await expect.element(inside).toBeVisible();
  await opened();
  const button = gear.element().getBoundingClientRect();
  const menu = inside.element().closest("[popover]")!.getBoundingClientRect();
  expect(menu.top).toBeGreaterThanOrEqual(button.bottom);
  expect(menu.top - button.bottom).toBeLessThan(16);
  expect(Math.abs(menu.right - button.right)).toBeLessThan(1);
  expect(menu.right).toBeLessThanOrEqual(window.innerWidth);
});
