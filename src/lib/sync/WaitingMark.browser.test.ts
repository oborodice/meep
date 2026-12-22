import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { NARROWEST_WIDE, setViewport } from "../../test/viewport";
import WaitingMark from "./WaitingMark.svelte";

// いつ印を付けるか・カードの中のほかのものと重ならないかは、カード(MemoCard・TrashCard)のテストで確かめている
const mark = page.getByRole("img", { name: "未送信" });

// カード(重ねる位置の基準)の代わりの枠に出し、その枠を返す
async function shownInCard(): Promise<HTMLElement> {
  const { container } = await render(WaitingMark);
  container.style.cssText = "position: relative; width: 200px; height: 80px";
  return container;
}

it("読み上げに、まだ送っていないことを伝える(絵だけでは伝わらないため)", async () => {
  await render(WaitingMark);
  await expect.element(mark).toBeVisible();
});

it("広い画面では、マウスを重ねたときにも、同じ言葉を出す(印がマウスを受ける)", async () => {
  await setViewport(NARROWEST_WIDE);
  await shownInCard();
  await expect.element(mark).toHaveAttribute("title", "未送信");
  const { left, right, top, bottom } = mark.element().getBoundingClientRect();
  const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  expect(mark.element().contains(hit)).toBe(true);
});

it("カードの中のほかのアイコンと同じ16px", async () => {
  await render(WaitingMark);
  expect(mark.element().querySelector("svg")!.getBoundingClientRect().width).toBe(16);
});

it("カード(重ねる位置の基準)の右の縁に重ねて出し、カードの上へははみ出さない(カードの間は狭く、上のカードに掛からないように)", async () => {
  const container = await shownInCard();
  const card = container.getBoundingClientRect();
  const icon = mark.element().getBoundingClientRect();
  expect(icon.left).toBeLessThan(card.right);
  expect(icon.right).toBeGreaterThan(card.right);
  expect(icon.top).toBeGreaterThanOrEqual(card.top);
});
