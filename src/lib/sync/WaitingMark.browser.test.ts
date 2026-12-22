import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import WaitingMark from "./WaitingMark.svelte";

// いつ印を付けるか・カードの中のほかのものと重ならないかは、カード(MemoCard・TrashCard)のテストで確かめている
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

it("カード(重ねる位置の基準)の右の縁に重ねて出し、カードの上へははみ出さない(カードの間は狭く、上のカードに掛からないように)", async () => {
  const { container } = await render(WaitingMark);
  container.style.cssText = "position: relative; width: 200px; height: 80px";
  const card = container.getBoundingClientRect();
  const icon = mark.element().getBoundingClientRect();
  expect(icon.left).toBeLessThan(card.right);
  expect(icon.right).toBeGreaterThan(card.right);
  expect(icon.top).toBeGreaterThanOrEqual(card.top);
});
