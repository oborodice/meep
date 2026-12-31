import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import { contrastWithBackground } from "../../../test/color";
import { isOneLine } from "../../../test/one-line";
import EmptyMessage from "./EmptyMessage.svelte";

const TEXT = "このカテゴリにメモはありません。上の欄から追加すると、ここに入ります。";
const message = page.getByText(TEXT);

it("文ごとに行を分け、1文ずつ1行に出す(最後の「す。」だけが次の行に落ちないように)", async () => {
  await render(EmptyMessage, { text: TEXT });
  await expect.element(message).toBeVisible();
  const lines = [...message.element().children];
  expect(lines.map((line) => line.textContent)).toEqual([
    "このカテゴリにメモはありません。",
    "上の欄から追加すると、ここに入ります。",
  ]);
  expect(lines.every(isOneLine)).toBe(true);
  expect(lines[1].getBoundingClientRect().top).toBeGreaterThan(
    lines[0].getBoundingClientRect().top,
  );
});

it("1文なら、そのまま1行に出す", async () => {
  await render(EmptyMessage, { text: "ゴミ箱は空です。" });
  const element = page.getByText("ゴミ箱は空です。").element();
  expect(element.textContent).toBe("ゴミ箱は空です。");
  expect(isOneLine(element)).toBe(true);
});

it("プログラムからだけ選べる(空になったときに選ぶため。Tab ではたどらない)", async () => {
  await render(EmptyMessage, { text: "ゴミ箱は空です。" });
  // 文ごとの行ではなく、文言全体を選ぶ
  const element = page.getByText("ゴミ箱は空です。").element().closest("p")!;
  expect(element.tabIndex).toBe(-1);
  element.focus();
  expect(document.activeElement).toBe(element);
});

it("ふつうの大きさの文字で、左右の真ん中にそろえ、控えめな色でも読める(比4.5以上)", async () => {
  await render(EmptyMessage, { text: TEXT });
  await expect.element(message).toBeVisible();
  const style = getComputedStyle(message.element());
  expect(style.fontSize).toBe("16px");
  expect(style.textAlign).toBe("center");
  expect(await contrastWithBackground(message.element())).toBeGreaterThanOrEqual(4.5);
});

it("縦に並べて広げた親の中では、前のものの下に残った高さの、上下の真ん中に出す", async () => {
  const { container } = await render(EmptyMessage, { text: TEXT });
  // テストのファイルのクラスは CSS に入らないため、直接書く
  Object.assign(container.style, { display: "flex", flexDirection: "column", height: "600px" });
  container.insertAdjacentHTML("afterbegin", `<div style="height: 100px"></div>`);
  await expect.element(message).toBeVisible();
  const box = message.element().getBoundingClientRect();
  const parent = container.getBoundingClientRect();
  const above = box.top - (parent.top + 100);
  const below = parent.bottom - box.bottom;
  expect(above).toBeGreaterThan(100);
  expect(Math.abs(above - below)).toBeLessThan(1);
});
