import CheckIcon from "@lucide/svelte/icons/check";
import PlusIcon from "@lucide/svelte/icons/plus";
import { expect, it } from "vitest";
import { render } from "vitest-browser-svelte";
import Icon from "./Icon.svelte";
import { drawingOf } from "../../test/drawing";
import { isUpsideDown } from "../../test/upside-down";

// 「+」の絵を渡したアイコン
async function show(props: { size: "sm" | "md"; class?: string }): Promise<SVGSVGElement> {
  const { container } = await render(Icon, { icon: PlusIcon, ...props });
  return container.querySelector("svg")!;
}

it.each([
  ["sm", 16],
  ["md", 20],
] as const)("大きさ %s は %ipx の正方形", async (size, px) => {
  const box = (await show({ size })).getBoundingClientRect();
  expect([box.width, box.height]).toEqual([px, px]);
});

it("線は文字の色で、太さ2・端と角を丸める。中は塗らない", async () => {
  const svg = await show({ size: "sm" });
  const style = getComputedStyle(svg);
  expect(style.stroke).toBe(style.color);
  expect(svg.getAttribute("stroke-width")).toBe("2");
  expect(svg.getAttribute("stroke-linecap")).toBe("round");
  expect(svg.getAttribute("stroke-linejoin")).toBe("round");
  expect(svg.getAttribute("fill")).toBe("none");
  expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
});

it("渡した絵を描く", async () => {
  const { innerHTML } = await show({ size: "sm" });
  expect(innerHTML).toBe(drawingOf(PlusIcon));
  expect(innerHTML).not.toBe(drawingOf(CheckIcon));
});

it("読み上げでは読まない(名前はボタンの側に付ける)", async () => {
  expect((await show({ size: "sm" })).getAttribute("aria-hidden")).toBe("true");
});

it("渡したクラスも付ける(回す・向きを変える等)", async () => {
  expect(isUpsideDown(await show({ size: "md" }))).toBe(false);
  expect(isUpsideDown(await show({ size: "md", class: "rotate-180" }))).toBe(true);
});
