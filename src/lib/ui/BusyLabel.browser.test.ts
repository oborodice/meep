import { createRawSnippet } from "svelte";
import { expect, it } from "vitest";
import { render } from "vitest-browser-svelte";
import { cssColor } from "../../test/color";
import { placement, spinner } from "../../test/placement";
import BusyLabel from "./BusyLabel.svelte";

const text = createRawSnippet(() => ({ render: () => "<span>サインイン</span>" }));

type Props = Partial<Parameters<typeof BusyLabel>[1]>;

// 押せないボタン(文字が薄い色)の中に置いたときを見るため、周りの文字の色を変えておく
const DIMMED = "rgb(200, 200, 200)";

async function show(props: Props = {}) {
  const result = await render(BusyLabel, { busy: false, size: "sm", children: text, ...props });
  result.container.style.color = DIMMED;
  return result;
}

it("busy の間だけ、回る印を出し、読み上げない(待っていることは、ボタンの aria-busy で伝える)", async () => {
  const { container, rerender } = await show();
  expect(spinner(container)).toBeNull();
  await rerender({ busy: true });
  const mark = spinner(container)!;
  expect(mark.getBoundingClientRect().width).toBeGreaterThan(0);
  expect(mark.getAttribute("aria-hidden")).toBe("true");
  expect(container.textContent).toBe("サインイン");
  await rerender({ busy: false });
  expect(spinner(container)).toBeNull();
});

it("印は文字の右の外に出し、場所を取らない(ボタンが広がったり、文字がずれたりしないように)", async () => {
  const { container, rerender } = await show();
  const label = container.firstElementChild!;
  const before = placement(label);
  await rerender({ busy: true });
  expect(placement(label)).toEqual(before);
  expect(spinner(container)!.getBoundingClientRect().left).toBeGreaterThan(
    before.text![0] + before.text![2],
  );
});

it.each([
  ["xs", 16],
  ["sm", 20],
] as const)("印の大きさは %s で %ipx", async (size, width) => {
  const { container } = await show({ busy: true, size });
  expect(spinner(container)!.getBoundingClientRect().width).toBe(width);
});

it("印は、押せないボタンの薄い色ではなく、いつもの文字の色(薄いと見えないため)", async () => {
  const { container } = await show({ busy: true });
  expect(getComputedStyle(spinner(container)!).color).toBe(cssColor("var(--color-base-content)"));
});

it("inheritColor なら、印は周りの文字と同じ色(押せない間も薄くならない所で、周りに合わせる)", async () => {
  const { container } = await show({ busy: true, inheritColor: true });
  expect(getComputedStyle(spinner(container)!).color).toBe(DIMMED);
});
