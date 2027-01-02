import { expect, it } from "vitest";
import { render } from "vitest-browser-svelte";
import { leadingWarning } from "../../test/warning";
import WarningIcon from "./WarningIcon.svelte";

// 1行の高さ(14pxの文字の行の高さ。px)
const LINE = 20;

// 置く側と同じく、印と文を横に並べる(rowClass: 並べる枠のクラス)。文は狭い幅で折り返す
async function showWithText(rowClass: string) {
  const { container } = await render(WarningIcon);
  container.className = `${rowClass} text-sm`;
  container.style.width = "140px";
  const text = document.createElement("span");
  text.textContent =
    "未送信の変更が2件あります。1日以上残っているものがあるため、通信の状態とサーバを確認してください。";
  container.append(text);
  return { icon: container.querySelector("svg")!, text };
}

it("「!」の入った三角を、16pxで描く", async () => {
  const { icon } = await showWithText("flex gap-1.5");
  expect(leadingWarning(icon.parentElement!)).toBe(icon);
  const box = icon.getBoundingClientRect();
  expect([box.width, box.height]).toEqual([16, 16]);
});

it("読み上げでは読まない(急ぎかどうかは、読み上げの囲みで伝わるため)", async () => {
  const { icon } = await showWithText("flex gap-1.5");
  expect(icon.getAttribute("aria-hidden")).toBe("true");
});

// 横に並べる行(赤の文)と、中を縦の真ん中にそろえる知らせの枠(同期の知らせ)
it.each([
  ["赤の文の行", "flex gap-1.5"],
  ["同期の知らせの枠", "alert gap-1.5"],
])("文が折り返しても(%s)、印は1行目の真ん中にそろえ、縮めない", async (_, rowClass) => {
  const { icon, text } = await showWithText(rowClass);
  const line = text.getBoundingClientRect();
  expect(line.height).toBeGreaterThan(LINE);
  const box = icon.getBoundingClientRect();
  expect(Math.abs(box.top + box.height / 2 - (line.top + LINE / 2))).toBeLessThanOrEqual(1);
  expect(box.width).toBe(16);
});
