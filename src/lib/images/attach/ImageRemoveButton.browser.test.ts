import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import ImageRemoveButton from "./ImageRemoveButton.svelte";
import { focusedOutsideInput } from "../../../test/outside-input";
import { tooltipText } from "../../../test/tooltip";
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

it("マウスを重ねた・キーボードで選んだときにも、名前を出す(「×」だけでは何をするか分かりにくいため)", async () => {
  await render(ImageRemoveButton, { position: 3, onremove: vi.fn() });
  expect(await tooltipText(button)).toBe("画像3を削除");
});

it("押しても、入力欄から選択を移さない(続けて外せるように)", async () => {
  await render(ImageRemoveButton, { position: 3, onremove: vi.fn() });
  const textarea = focusedOutsideInput("textarea");
  await userEvent.click(button);
  expect(document.activeElement).toBe(textarea);
});

it("押せる所は、「×」を真ん中にした 32px 四方(指で押しやすいように)", async () => {
  // サムネイル(64px 四方)の代わりの枠に置く。周りを測れるよう、画面の端から離す
  const { container } = await render(ImageRemoveButton, { position: 3, onremove: vi.fn() });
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
