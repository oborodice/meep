import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import WaitingMark from "./WaitingMark.svelte";

// いつ印を付けるかは、MemoCard のテストで確かめている
const mark = page.getByRole("img", { name: "未送信" });

it("読み上げに、まだ送っていないことを伝える(絵だけでは伝わらないため)", async () => {
  await render(WaitingMark);
  await expect.element(mark).toBeVisible();
});

it("マウスを重ねたときにも、同じ言葉を出す", async () => {
  await render(WaitingMark);
  await expect.element(mark).toHaveAttribute("title", "未送信");
});

it("カードの中のほかのアイコンと同じ16px", async () => {
  await render(WaitingMark);
  expect(mark.element().querySelector("svg")!.getBoundingClientRect().width).toBe(16);
});
