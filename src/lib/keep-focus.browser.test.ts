import { expect, it, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import { keepFocus } from "./keep-focus";

// 入力欄と、押すボタンを置く。keep を渡すと、ボタンに keepFocus を付ける
function place(keep: boolean) {
  const textarea = document.body.appendChild(document.createElement("textarea"));
  const button = document.body.appendChild(document.createElement("button"));
  button.textContent = "押す";
  if (keep) button.addEventListener("pointerdown", keepFocus);
  onTestFinished(() => {
    textarea.remove();
    button.remove();
  });
  textarea.focus();
  return textarea;
}

it("付けたボタンを押しても、入力欄を選んだまま", async () => {
  const textarea = place(true);
  await userEvent.click(page.getByRole("button", { name: "押す" }));
  expect(document.activeElement).toBe(textarea);
});

it("付けていなければ、押したボタンに選択が移る(確かめ方が効いていることの確かめ)", async () => {
  place(false);
  await userEvent.click(page.getByRole("button", { name: "押す" }));
  expect(document.activeElement).toBe(page.getByRole("button", { name: "押す" }).element());
});
