import { afterAll, beforeAll, expect, it } from "vitest";
import { addNameOf } from "./name-of.ts";
import { openSmallPage } from "./test/small-page.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
beforeAll(async () => {
  small = await openSmallPage();
  await small.tab.evaluate(addNameOf);
});
afterAll(() => small?.close());

it("欄は、aria-label、名札(label)の文字、属性の順に、初めにあるもので呼ぶ。長い文字は、1行にして30字で切る", async () => {
  await small.show(`<label>外の名札<input aria-label="呼び名"></label>
    <label>名札<select><option>項目</option></select></label>
    <label>項目の種類<select><option>項目</option></select></label>
    <label><button>保存</button></label>
    <label for="c">日付の順</label><select id="c"><option>日付</option></select><input id="a" type="email">
    <input name="b" placeholder="案内"><input>
    <button>牛乳を
      買う${"長い".repeat(20)}</button>`);
  const names = await small.tab.evaluate(() =>
    [...document.querySelectorAll("input, select, button")].map(window.nameOf),
  );
  expect(names).toEqual([
    "<input> 呼び名",
    "<select> 名札",
    "<select> 項目の種類",
    "<button> 保存",
    "<select> 日付の順",
    '<input id="a" type="email">',
    '<input name="b" placeholder="案内">',
    "<input>",
    `<button> 牛乳を 買う${"長い".repeat(12)}`,
  ]);
});
