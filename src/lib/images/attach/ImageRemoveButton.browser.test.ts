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
