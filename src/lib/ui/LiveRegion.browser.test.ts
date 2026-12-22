import { createRawSnippet } from "svelte";
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import LiveRegion from "./LiveRegion.svelte";
import { isVisuallyHidden } from "../../test/visually-hidden";

const region = page.getByRole("status");
const children = createRawSnippet(() => ({ render: () => "<span>知らせ</span>" }));

it("出していない間も、読み上げの囲みを空のまま、大きさなしで並びの外に置く", async () => {
  await render(LiveRegion, { shown: false, children });
  await expect.element(region).toBeEmptyDOMElement();
  expect(getComputedStyle(region.element()).position).toBe("absolute");
  const { width, height } = region.element().getBoundingClientRect();
  expect([width, height]).toEqual([0, 0]);
});

it("出したら、同じ囲みの中に知らせを入れ、並びの中に戻す。消したら空に戻す(囲みごと出し入れすると、読まれないことがあるため)", async () => {
  const { rerender } = await render(LiveRegion, { shown: false, children });
  const element = region.element();
  await rerender({ shown: true });
  await expect.element(region).toHaveTextContent("知らせ");
  expect(region.element()).toBe(element);
  expect(getComputedStyle(element).position).toBe("static");
  await rerender({ shown: false });
  await expect.element(region).toBeEmptyDOMElement();
  expect(region.element()).toBe(element);
});

it("急ぎ(urgent)なら、すぐ読む囲み(alert)にする", async () => {
  await render(LiveRegion, { shown: true, urgent: true, children });
  await expect.element(page.getByRole("alert")).toHaveTextContent("知らせ");
  await expect.element(region).not.toBeInTheDocument();
});

it("渡したクラスは、出している間も出していない間も、囲みに付ける(読み上げだけに伝え、見た目では隠すとき等)", async () => {
  const { rerender } = await render(LiveRegion, { shown: false, class: "sr-only", children });
  expect(isVisuallyHidden(region.element())).toBe(true);
  await rerender({ shown: true });
  await expect.element(region).toHaveTextContent("知らせ");
  expect(isVisuallyHidden(region.element())).toBe(true);
});
