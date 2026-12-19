import { expect, it, onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";
import { lastInputWasPointer } from "./input-modality";

// 押した所・押したキーの知らせを、先へ伝えないボタンを置き、選んでおく
function place() {
  const button = document.body.appendChild(document.createElement("button"));
  button.textContent = "押す";
  for (const type of ["pointerdown", "keydown"]) {
    button.addEventListener(type, (e) => e.stopPropagation());
  }
  onTestFinished(() => button.remove());
  button.focus();
  return page.getByRole("button", { name: "押す" });
}

it("押したら押したもの、キーを押したらキーにする(受けた部品が知らせを止めても)", async () => {
  const button = place();
  await userEvent.click(button);
  expect(lastInputWasPointer()).toBe(true);
  await userEvent.keyboard("{Shift}");
  expect(lastInputWasPointer()).toBe(false);
  await userEvent.click(button);
  expect(lastInputWasPointer()).toBe(true);
});
