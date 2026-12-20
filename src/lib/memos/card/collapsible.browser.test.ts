import { expect, it, onTestFinished } from "vitest";
import { BORDER, measuredTextarea, PADDING } from "../../../test/measured-textarea";
import { applyTextSpacing } from "../../../test/text-spacing";
import { quietPeriod } from "../../../test/wait";
import { fitHeight } from "../../autosize";
import { Collapsible } from "./collapsible.svelte";

// 本物のブラウザで測らないと分からないこと(折り返しの数え方・折りたたんだ高さ・幅の変化)を確かめる。
// 何行で折りたたむかの決まり(10行)と、出し入れの動きは、collapsible.svelte.test.ts と CardBody のテストで確かめている。
// 何行を超えたら折りたたむか。短い本文で確かめられるよう、少なくする
const LINES = 3;
// 入力欄の1行に入る「あ」の数(measured-textarea.ts の WIDTH の説明)
const PER_LINE = 9;

// アプリの入力欄と同じく、はみ出した分を隠す
function textarea(value: string): HTMLTextAreaElement {
  return measuredTextarea(value, { overflowHidden: true });
}

function attached(input: HTMLTextAreaElement): Collapsible {
  const collapsible = new Collapsible(LINES);
  onTestFinished(collapsible.attach(input));
  return collapsible;
}

it.each([
  ["ちょうど収まるなら、たたまない", PER_LINE * LINES, false],
  ["1文字でもはみ出したら、たたむ", PER_LINE * LINES + 1, true],
])("改行がなくても、折り返した行を数える(%s)", (_, length, long) => {
  expect(attached(textarea("あ".repeat(length))).long).toBe(long);
});

it("たたんだ高さは、決まった行数ちょうど(次の行の頭がのぞかない)", () => {
  const collapsible = attached(textarea("あ".repeat(PER_LINE * LINES + 1)));
  // 決まった行数ちょうどの本文の、中身と余白の高さ(ブラウザが測った値)から、下の余白を引き、上下の枠を足す
  const fits = textarea(Array.from({ length: LINES }, () => "あ").join("\n"));
  expect(collapsible.height).toBe(fits.scrollHeight - PADDING + BORDER * 2);
});

it("長かった本文が短くなったら、測り直したときに、たたむのをやめる(前の高さのままにしない)", () => {
  const input = textarea("あ".repeat(PER_LINE * LINES + 1));
  const collapsible = attached(input);
  expect(collapsible.long).toBe(true);
  // 全文を出して書いている間は、入力のたびに autosize が入力欄を全文の高さに広げている
  fitHeight(input);
  input.value = "あ";
  collapsible.measure();
  expect(collapsible.long).toBe(false);
});

it("幅が狭まって折り返しが増えたら、測り直してたたむ", async () => {
  const input = textarea("あ".repeat(PER_LINE * LINES));
  const collapsible = attached(input);
  expect(collapsible.long).toBe(false);
  input.style.width = "150px";
  await expect.poll(() => collapsible.long).toBe(true);
});

it("文字の間が広がって折り返しが増えたら、測り直してたたむ", async () => {
  const collapsible = attached(textarea("あ".repeat(PER_LINE * LINES)));
  expect(collapsible.long).toBe(false);
  applyTextSpacing();
  await expect.poll(() => collapsible.long).toBe(true);
});

it("外したら、幅が狭まって折り返しが増えても、測り直さない", async () => {
  const input = textarea("あ".repeat(PER_LINE * LINES));
  const collapsible = new Collapsible(LINES);
  collapsible.attach(input)();
  input.style.width = "150px";
  await quietPeriod();
  expect(collapsible.long).toBe(false);
});
