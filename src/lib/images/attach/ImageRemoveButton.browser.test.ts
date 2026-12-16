import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageRemoveButton from "./ImageRemoveButton.svelte";

const button = page.getByRole("button", { name: "画像3を削除" });

it("何枚目かを名前に入れ、押すと知らせる", async () => {
  const onclick = vi.fn();
  await render(ImageRemoveButton, { n: 3, onclick });
  await userEvent.click(button);
  expect(onclick).toHaveBeenCalledOnce();
});

it("マウスを重ねたときにも、名前を出す(「×」だけでは何をするか分かりにくいため)", async () => {
  await render(ImageRemoveButton, { n: 3, onclick: vi.fn() });
  await expect.element(button).toHaveAttribute("title", "画像3を削除");
});

it("押しても、入力欄から選択を移さない(続けて外せるように)", async () => {
  const textarea = document.body.appendChild(document.createElement("textarea"));
  try {
    await render(ImageRemoveButton, { n: 3, onclick: vi.fn() });
    textarea.focus();
    await userEvent.click(button);
    expect(document.activeElement).toBe(textarea);
  } finally {
    textarea.remove();
  }
});

it("押せる所は、「×」を真ん中にした 32px 四方(指で押しやすいように)", async () => {
  // サムネイル(64px 四方)の代わりの枠に置く。周りを測れるよう、画面の端から離す
  const { container } = await render(ImageRemoveButton, { n: 3, onclick: vi.fn() });
  container.style.cssText = "position: relative; margin: 40px; width: 64px; height: 64px";
  const shown = button.element().getBoundingClientRect();
  const hits = (x: number, y: number) => button.element().contains(document.elementFromPoint(x, y));
  // 見た目の周り 4px の所(広げた所の四隅の近く)は押せる
  expect(hits(shown.left - 3, shown.top - 3)).toBe(true);
  expect(hits(shown.right + 3, shown.bottom + 3)).toBe(true);
  // その外は押せない
  expect(hits(shown.left - 6, shown.top + 12)).toBe(false);
  expect(hits(shown.right + 6, shown.top + 12)).toBe(false);
  expect(hits(shown.left + 12, shown.top - 6)).toBe(false);
  expect(hits(shown.left + 12, shown.bottom + 6)).toBe(false);
});
