import { expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";
import { LINE, measuredTextarea } from "../test/measured-textarea";
import { autosize } from "./autosize";

// 本物のブラウザで、入力欄の高さが中身に合うかを確かめる(高さの変え方そのものは autosize.test.ts で確かめている)。
// 高さには、上下の枠の分だけ中身が隠れる件があるため、決まるまで、行どうしの高さの差で確かめる。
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
