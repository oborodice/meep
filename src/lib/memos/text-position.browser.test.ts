import { expect, it, onTestFinished } from "vitest";
import { textPosition } from "./text-position";

// 枠・余白・字の大きさ・行の高さを決めた入力欄。文字の左端は、枠と余白の内側(INSET)から始まる。
// 字の大きさと行の高さは、ページの既定(16px と、その1.5倍)と違う値にする(複製に写していないと、ずれて分かるように)。
// 上端と高さは、行ではなく文字の箱のものが返る(直すかを決めるまで、この差に左右されない確かめにする)
const BORDER = 2;
const PADDING = 8;
const INSET = BORDER + PADDING;
const LINE = 26;

function textarea(value: string, rows = 10): HTMLTextAreaElement {
  const element = document.createElement("textarea");
  Object.assign(element.style, {
    boxSizing: "border-box",
    width: "200px",
    border: `${BORDER}px solid`,
    padding: `${PADDING}px`,
    fontSize: "20px",
    lineHeight: `${LINE}px`,
    resize: "none",
  });
  element.rows = rows;
  element.value = value;
  document.body.append(element);
  onTestFinished(() => element.remove());
  return element;
}

// 測った位置から数えた、最初の文字から最後の文字までの行の数
function measuredLines(input: HTMLTextAreaElement): number {
  const last = input.value.length - 1;
  return (textPosition(input, last).top - textPosition(input, 0).top) / LINE + 1;
}

// 入力欄が自分で並べた、中身の行の数(scrollHeight は、上下の余白を含む)
function textareaLines(input: HTMLTextAreaElement): number {
  return (input.scrollHeight - PADDING * 2) / LINE;
}

it("1行目の先頭は、枠と余白の内側から始まる", () => {
  expect(textPosition(textarea("あい"), 0).left).toBe(INSET);
});

it("改行の後の文字は、1行下の左端", () => {
  const input = textarea("あ\nい");
  const first = textPosition(input, 0);
  expect(textPosition(input, 2)).toEqual({ ...first, top: first.top + LINE });
});

it("文字の後ろ(末尾)も測れ、前の文字より右にある", () => {
  const input = textarea("あい");
  const end = textPosition(input, 2);
  expect(end.top).toBe(textPosition(input, 0).top);
  expect(end.left).toBeGreaterThan(textPosition(input, 1).left);
});

it("長い行は、入力欄と同じ所で折り返す(最後の文字が、入力欄の中身の最後の行にある)", () => {
  const input = textarea("あ".repeat(40), 1);
  expect(measuredLines(input)).toBe(textareaLines(input));
  expect(measuredLines(input)).toBeGreaterThan(1);
});

it("折り返した次の文字は、左端から始まる", () => {
  const input = textarea("あ".repeat(40));
  const tops = Array.from({ length: 40 }, (_, index) => textPosition(input, index).top);
  const wrapped = tops.findIndex((top) => top > tops[0]);
  expect(wrapped).toBeGreaterThan(0);
  expect(textPosition(input, wrapped).left).toBe(INSET);
});

it("長いURLは、入力欄と同じ所で、語の途中から折り返す", () => {
  const url = `https://example.com/${"a".repeat(60)}`;
  const input = textarea(url, 1);
  expect(measuredLines(input)).toBe(textareaLines(input));
  expect(measuredLines(input)).toBeGreaterThan(1);
});

it("行に収まらない英単語は、先頭の文字も、語の残りと一緒に次の行の左端へ送る", () => {
  const value = `${"a".repeat(8)} ${"b".repeat(10)}`;
  const input = textarea(value);
  const head = textPosition(input, value.indexOf("b"));
  expect(head.top).toBe(textPosition(input, 0).top + LINE);
  expect(head.left).toBe(INSET);
  expect(textPosition(input, value.length - 1).top).toBe(head.top);
});

it("入力欄をスクロールした分だけ、上にずらす", () => {
  const input = textarea("1\n2\n3\n4", 1);
  const before = textPosition(input, 6);
  input.scrollTop = LINE;
  expect(input.scrollTop).toBe(LINE);
  expect(textPosition(input, 6).top).toBe(before.top - LINE);
});

it("測った後に、見えない複製を残さない", () => {
  const input = textarea("あい");
  const count = document.body.childElementCount;
  textPosition(input, 1);
  expect(document.body.childElementCount).toBe(count);
});
