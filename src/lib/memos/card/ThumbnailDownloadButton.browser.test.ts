import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ThumbnailDownloadButton from "./ThumbnailDownloadButton.svelte";
import { focusedOutsideInput } from "../../../test/outside-input";
import { gate } from "../../../test/gate";

const button = page.getByRole("button", { name: "画像3をダウンロード" });

it("何枚目かを名前に入れ、押すと知らせる", async () => {
  const ondownload = vi.fn(async () => {});
  await render(ThumbnailDownloadButton, { position: 3, ondownload });
  await userEvent.click(button);
  expect(ondownload).toHaveBeenCalledOnce();
});

// 押せない見た目・回る印の出し方は、IconButton のテストで確かめている
it("済むまでは、押せないと伝え、待っていることを伝え、押しても、もう一度は知らせない。選択はボタンに残す。済んだら戻す", async () => {
  const { opened, open } = gate();
  const ondownload = vi.fn(() => opened);
  await render(ThumbnailDownloadButton, { position: 3, ondownload });
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  (button.element() as HTMLButtonElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(button).toHaveAttribute("aria-disabled", "true");
  await expect.element(button).toHaveAttribute("aria-busy", "true");
  await userEvent.keyboard("{Enter}");
  await button.click({ force: true });
  expect(ondownload).toHaveBeenCalledOnce();
  await expect.element(button).toHaveFocus();

  open();
  await expect.element(button).toHaveAttribute("aria-disabled", "false");
  await expect.element(button).toHaveAttribute("aria-busy", "false");
  await button.click();
  expect(ondownload).toHaveBeenCalledTimes(2);
});

it("押しても、入力欄から選択を移さない(カードから離れたとみなされ、ボタンごと隠れないように)", async () => {
  await render(ThumbnailDownloadButton, { position: 3, ondownload: async () => {} });
  const textarea = focusedOutsideInput("textarea");
  await userEvent.click(button);
  expect(document.activeElement).toBe(textarea);
});
