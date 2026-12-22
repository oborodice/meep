import { createRawSnippet } from "svelte";
import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { tooltipText } from "../../test/tooltip";
import { cssColor } from "../../test/color";
import { spinner } from "../../test/placement";
import IconButton from "./IconButton.svelte";

const button = page.getByRole("button", { name: "削除" });
const line = createRawSnippet(() => ({ render: () => "<path d='M18 6 6 18' />" }));

type Props = Partial<Parameters<typeof IconButton>[1]>;

function show(props: Props = {}) {
  return render(IconButton, { label: "削除", size: "sm", children: line, ...props });
}

it("文字は出さずにアイコンで出し、読み上げと吹き出しで名前を伝える(絵だけでは何をするか分かりにくいため)", async () => {
  await show();
  await expect.element(button).toHaveTextContent("");
  expect(await tooltipText(button)).toBe("削除");
  // 読み上げの名前は aria-label で付ける(title だけで付く名前は、読み上げによっては読まれないため)
  await expect.element(button).toHaveAttribute("aria-label", "削除");
  await expect.element(button).toHaveAttribute("type", "button");
  expect(button.element().querySelector("svg path")?.getAttribute("d")).toBe("M18 6 6 18");
});

it("吹き出しの名前を分けて渡したら、読み上げの名前はそのまま、吹き出しにだけそれを出す", async () => {
  await show({ label: "「買い物」を削除", title: "削除" });
  const named = page.getByRole("button", { name: "「買い物」を削除" });
  await expect.element(named).toHaveAttribute("aria-label", "「買い物」を削除");
  expect(await tooltipText(named)).toBe("削除");
});

// 大きさごとの寸法は Icon のテストで確かめている。ここは、渡した大きさを Icon に渡しているか
it("アイコンは、渡した大きさとクラスで出す", async () => {
  const width = async (size: "sm" | "md") => {
    const { unmount } = await show({ size, iconClass: "rotate-180" });
    const svg = button.element().querySelector("svg")!;
    expect(svg).toHaveClass("rotate-180");
    const { width } = svg.getBoundingClientRect();
    unmount();
    return width;
  };
  expect(await width("md")).toBeGreaterThan(await width("sm"));
});

it("ボタンには、渡したクラスを付け、決まった形(正方形)はそのまま", async () => {
  await show({ class: "text-error" });
  await expect.element(button).toHaveClass("text-error");
  const box = button.element().getBoundingClientRect();
  expect(box.width).toBeGreaterThan(0);
  expect(box.width).toBe(box.height);
});

it("ほか(押したときの処理・aria-expanded 等)は、そのままボタンに渡す", async () => {
  const onclick = vi.fn();
  await show({ onclick, "aria-expanded": true });
  await userEvent.click(button);
  expect(onclick).toHaveBeenCalledOnce();
  await expect.element(button).toHaveAttribute("aria-expanded", "true");
});

it("inactive の間は、押せないと伝え、押しても何もしない。押しは下へ素通りさせず、ボタンで受ける。指の形のカーソルにしない", async () => {
  const onclick = vi.fn();
  const { rerender } = await show({ onclick, inactive: true });
  await expect.element(button).toHaveAttribute("aria-disabled", "true");
  // disabled にはしない(押した後に押せなくすると、選択がボタンから外れるため)
  expect((button.element() as HTMLButtonElement).disabled).toBe(false);
  await button.click({ force: true });
  expect(onclick).not.toHaveBeenCalled();
  const box = button.element().getBoundingClientRect();
  const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  expect(button.element().contains(hit)).toBe(true);
  await userEvent.hover(button, { force: true });
  expect(getComputedStyle(button.element()).cursor).toBe("default");

  await rerender({ inactive: false });
  await expect.element(button).toHaveAttribute("aria-disabled", "false");
  await button.click();
  expect(onclick).toHaveBeenCalledOnce();
});

it("busy の間は、アイコンを回る印に替え、読み上げにも待っていると伝える", async () => {
  await show({ busy: true });
  expect(button.element().querySelector("svg")).toBeNull();
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  // 替えた印が、アイコンの場所に見えている
  const mark = spinner(button.element())!.getBoundingClientRect();
  expect(mark.width).toBeGreaterThan(0);
});

it("busy の印は、押せない(inactive)間も、薄い色にせず、いつもの文字の色にする(薄いと見えないため)", async () => {
  await show({ busy: true, inactive: true });
  const mark = spinner(button.element())!;
  expect(getComputedStyle(mark).color).toBe(cssColor("var(--color-base-content)"));
  expect(getComputedStyle(button.element()).color).not.toBe(getComputedStyle(mark).color);
});

it("ボタンの要素を、使う側に渡す(選んでいる場所を移すとき等)", async () => {
  let element: HTMLButtonElement | undefined;
  // 受け取り方(bind)を本物と同じにするため、渡す値を作り直さずにそのまま渡す
  await render(IconButton, {
    label: "削除",
    size: "sm",
    children: line,
    get element() {
      return element;
    },
    set element(value) {
      element = value;
    },
  });
  expect(element).toBe(button.element());
});
