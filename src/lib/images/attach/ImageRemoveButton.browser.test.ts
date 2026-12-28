import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageRemoveButton from "./ImageRemoveButton.svelte";
import { focusedOutsideInput } from "../../../test/outside-input";

const button = page.getByRole("button", { name: "画像3を削除" });

it("何枚目かを名前に入れ、押すと、キーボードで押したかを添えて知らせる", async () => {
  const onremove = vi.fn();
  await render(ImageRemoveButton, { position: 3, onremove });
  await userEvent.click(button);
  expect(onremove).toHaveBeenLastCalledWith(false);
  button.element().focus();
  await userEvent.keyboard("{Enter}");
  expect(onremove).toHaveBeenLastCalledWith(true);
});

it("押しても、入力欄から選択を移さない(続けて外せるように)", async () => {
  await render(ImageRemoveButton, { position: 3, onremove: vi.fn() });
  const textarea = focusedOutsideInput("textarea");
  await userEvent.click(button);
  expect(document.activeElement).toBe(textarea);
});
