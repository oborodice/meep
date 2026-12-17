import { createRawSnippet } from "svelte";
import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import IconButton from "./IconButton.svelte";

const button = page.getByRole("button", { name: "削除" });
const line = createRawSnippet(() => ({ render: () => "<path d='M18 6 6 18' />" }));

type Props = Partial<Parameters<typeof IconButton>[1]>;

function show(props: Props = {}) {
  return render(IconButton, { label: "削除", size: "sm", children: line, ...props });
}

it("文字は出さずにアイコンで出し、読み上げとマウスを重ねたとき(title)に名前を伝える(絵だけでは何をするか分かりにくいため)", async () => {
  await show();
  await expect.element(button).toHaveTextContent("");
  await expect.element(button).toHaveAttribute("title", "削除");
  // 読み上げの名前は aria-label で付ける(title だけで付く名前は、読み上げによっては読まれないため)
  await expect.element(button).toHaveAttribute("aria-label", "削除");
  await expect.element(button).toHaveAttribute("type", "button");
  expect(button.element().querySelector("svg path")?.getAttribute("d")).toBe("M18 6 6 18");
});

it("マウスを重ねたときの名前を分けて渡したら、読み上げの名前はそのまま、重ねたときだけそれを出す", async () => {
  await show({ label: "「買い物」を削除", title: "削除" });
  const named = page.getByRole("button", { name: "「買い物」を削除" });
  await expect.element(named).toHaveAttribute("aria-label", "「買い物」を削除");
  await expect.element(named).toHaveAttribute("title", "削除");
});

it("アイコンは、渡した大きさとクラスで出す", async () => {
  await show({ size: "md", iconClass: "rotate-180" });
  const svg = button.element().querySelector("svg")!;
  expect(svg).toHaveClass("size-5");
  expect(svg).toHaveClass("rotate-180");
});

it("ボタンには、決まったクラスに足して、渡したクラスを付ける", async () => {
  await show({ class: "text-error" });
  await expect
    .element(button)
    .toHaveClass("btn", "btn-ghost", "btn-square", "btn-sm", "text-error");
});

it("ほか(押したときの処理・押せないか等)は、そのままボタンに渡す", async () => {
  const onclick = vi.fn();
  await show({ onclick, "aria-expanded": true });
  await userEvent.click(button);
  expect(onclick).toHaveBeenCalledOnce();
  await expect.element(button).toHaveAttribute("aria-expanded", "true");
});

it("busy の間は、アイコンを回る印に替える", async () => {
  await show({ busy: true });
  expect(button.element().querySelector("svg")).toBeNull();
  expect(button.element().querySelector(".loading-spinner")).not.toBeNull();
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
