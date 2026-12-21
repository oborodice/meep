import { expect, it, onTestFinished } from "vitest";
import { INSET, LINE, measuredTextarea, PADDING } from "../../../../test/measured-textarea";
import { followTextLayout, textPosition } from "./text-position";

// 見える行は既定で10行(スクロールしないように)
function textarea(value: string, rows = 10): HTMLTextAreaElement {
  return measuredTextarea(value, { rows });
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

it("上端と高さは、文字の箱のもの(行の上下の隙間を除き、行の中に収まる)", () => {
  const { top, height } = textPosition(textarea("あい"), 0);
  expect(height).toBeLessThan(LINE);
  expect(top).toBeGreaterThan(INSET);
  expect(top + height).toBeLessThan(INSET + LINE);
});

it("改行の後の文字は、1行下の左端", () => {
  const input = textarea("あ\nい");
  const first = textPosition(input, 0);
  expect(textPosition(input, 2)).toEqual({ ...first, top: first.top + LINE });
});

it("文字の後ろ(本文の終わり)も、最後の文字と同じ行の、その右を測る(行の右の端近くでも。入力欄のカーソルと同じ)", () => {
  // 1行目に「見て 」、2行目に URL が右の端近くまで並ぶ
  const value = "見て https://example.com";
  const input = textarea(value);
  const last = textPosition(input, value.length - 1);
  const end = textPosition(input, value.length);
  expect(end.top).toBe(last.top);
  expect(end.left).toBeGreaterThan(last.left);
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

it("followTextLayout で設定を写した要素は、入力欄と同じ所で折り返す(URL の下線の層に使う)", () => {
  // 見える行を1行にし、入力欄の scrollHeight を中身の高さにする
  const input = textarea("あ".repeat(20), 1);
  const copy = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => copy.remove());
  Object.assign(copy.style, { whiteSpace: "pre-wrap", overflowWrap: "break-word" });
  copy.textContent = input.value;
  onTestFinished(followTextLayout(input, copy));
  expect(copy.scrollHeight).toBe(input.scrollHeight);
  expect(textareaLines(input)).toBe(3);
});
