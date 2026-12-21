import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageRemoveButton from "./ImageRemoveButton.svelte";
import { focusedOutsideInput } from "../../../test/outside-input";
import { expectAnnounced } from "../../../test/announced";
import Announcer from "../../ui/Announcer.svelte";

const button = page.getByRole("button", { name: "画像3を削除" });

it("何枚目かを名前に入れ、押すと知らせる", async () => {
  const onremove = vi.fn();
  await render(ImageRemoveButton, { position: 3, onremove });
  await userEvent.click(button);
  expect(onremove).toHaveBeenCalledOnce();
});

it("押したら、読み上げに伝える(隣の「×」に移ると、番号が詰まって同じ名前を読み、何も起きなかったように聞こえるため)。続けて押しても、また伝える", async () => {
  await render(ImageRemoveButton, { position: 3, onremove: vi.fn() });
  await render(Announcer);
  await expectAnnounced("画像を削除しました。", () => userEvent.click(button));
  await expectAnnounced("画像を削除しました。", () => userEvent.click(button));
});

it("押しても、入力欄から選択を移さない(続けて外せるように)", async () => {
  await render(ImageRemoveButton, { position: 3, onremove: vi.fn() });
  const textarea = focusedOutsideInput("textarea");
  await userEvent.click(button);
  expect(document.activeElement).toBe(textarea);
});
