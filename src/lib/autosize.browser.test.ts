import { expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";
import { commitComposition, startComposing } from "../test/ime";
import { LINE, measuredTextarea } from "../test/measured-textarea";
import { scrollToBottom } from "../test/scroll";
import { autosize, fitHeight } from "./autosize";

// 本物のブラウザで、入力欄の高さが中身に合うかを確かめる(高さの変え方そのものは autosize.test.ts で確かめている)。
// 入力欄は、アプリのカードと同じく1行から始める(行の数を決めないと、ブラウザの既定の2行が最低の高さになる)
function autosized() {
  const input = measuredTextarea("", { rows: 1 });
  onTestFinished(autosize(input));
  return input;
}

it("行を足すと、1行分ずつ高くなる", async () => {
  const input = autosized();
  await userEvent.type(input, "1");
  const one = input.offsetHeight;
  await userEvent.type(input, "{Enter}2{Enter}3");
  expect(input.offsetHeight).toBe(one + LINE * 2);
});

it("行を消すと、1行分ずつ低くなる", async () => {
  const input = autosized();
  await userEvent.type(input, "1{Enter}2{Enter}3");
  const three = input.offsetHeight;
  await userEvent.type(input, "{Backspace}{Backspace}");
  expect(input.offsetHeight).toBe(three - LINE);
});

it("長い行が折り返したときも、1行分ずつ高くなる(改行だけでなく)", async () => {
  const input = autosized();
  await userEvent.type(input, "あ");
  const one = input.offsetHeight;
  // 1行に9文字入るため、10文字目で2行目に折り返す
  await userEvent.type(input, "あ".repeat(9));
  expect(input.offsetHeight).toBe(one + LINE);
});

it("中身が隠れない(枠があっても、見える高さが中身の高さ以上)", async () => {
  const input = autosized();
  await userEvent.type(input, "1{Enter}2{Enter}3");
  expect(input.clientHeight).toBeGreaterThanOrEqual(input.scrollHeight);
});

// 画面より長い本文の入力欄。下には何も並んでいないため、高さを外すと、ページが画面より短くなる
const LONG = Array.from({ length: 60 }, (_, i) => `${i}行目`).join("\n");

it("画面より長い本文で変換を確定しても、ページが動かず、書いている行が見えたまま", async () => {
  const input = autosized();
  input.value = LONG;
  fitHeight(input);
  input.focus();
  input.setSelectionRange(LONG.length, LONG.length);
  scrollToBottom();
  const before = window.scrollY;
  expect(before).toBeGreaterThan(0);
  await startComposing("にほん");
  await commitComposition("日本");
  expect(input.value).toBe(`${LONG}日本`);
  expect(window.scrollY).toBe(before);
  expect(input.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
});

it("プログラムから1行減らしても、減った分しかページが動かない", () => {
  const input = autosized();
  input.value = LONG;
  fitHeight(input);
  scrollToBottom();
  const before = window.scrollY;
  input.value = LONG.slice(0, LONG.lastIndexOf("\n"));
  fitHeight(input);
  expect(window.scrollY).toBe(before - LINE);
});
