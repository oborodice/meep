import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { Page } from "playwright";
import { openSmallPage } from "../../audit/scripts/test/small-page.ts";
import { newWatchedDevice } from "./accessibility.ts";
import { announced } from "./announcements.ts";

let small: Awaited<ReturnType<typeof openSmallPage>>;
let tab: Page;
beforeAll(async () => {
  small = await openSmallPage(newWatchedDevice);
  tab = small.tab;
});
afterAll(() => small?.close());

const show = (html: string) => small.show(html);
beforeEach(async () => {
  await show("");
  await announced(tab);
});

it("読み上げの囲みに入った文を、読まれない所を除いて、1度だけ返す", async () => {
  await show('<p role="status"></p><p id="other"></p>');
  await tab.evaluate(() => {
    document.querySelector("[role=status]")!.innerHTML = '<i aria-hidden="true">1/2</i>1枚目';
    document.querySelector("#other")!.textContent = "囲みの外";
  });
  expect(await announced(tab)).toEqual(["status: 1枚目"]);
  expect(await announced(tab)).toEqual([]);
});

it("囲みから文が消えただけのときは、何も返さない", async () => {
  await show('<p role="status"><b>残る</b><i>消える</i></p>');
  await announced(tab);
  await tab.evaluate(() => document.querySelector("i")!.remove());
  expect(await announced(tab)).toEqual([]);
});

it("読み上げに渡らないものが増えた・変わっただけのときは、何も返さない", async () => {
  await show('<p role="status">残る<i aria-hidden="true">1</i></p>');
  await announced(tab);
  await tab.evaluate(() => {
    document.querySelector("i")!.firstChild!.nodeValue = "2";
    document.querySelector("i")!.append("3");
    document
      .querySelector("p")!
      .insertAdjacentHTML("beforeend", '<b aria-hidden="true"><u role="alert">印</u></b>');
  });
  expect(await announced(tab)).toEqual([]);
});

it("role のない aria-live の囲みも、囲みとして扱う", async () => {
  await show('<p aria-live="polite"></p>');
  await tab.evaluate(() => (document.querySelector("[aria-live]")!.textContent = "保存した"));
  expect(await announced(tab)).toEqual(["polite: 保存した"]);
});

it("今ある文を書き換えたときも、囲みの文を返す", async () => {
  await show('<p role="status">1件</p>');
  await announced(tab);
  await tab.evaluate(
    () => (document.querySelector("[role=status]")!.firstChild!.nodeValue = "2件"),
  );
  expect(await announced(tab)).toEqual(["status: 2件"]);
});

it("文と一緒に現れた囲みは、読まれないことがあると分かるように書く", async () => {
  await show('<p role="alert">失敗</p>');
  expect(await announced(tab)).toEqual(["arrived with its text, may not be read: alert: 失敗"]);
});

it("操作できない所の囲みに入った文は、読まれないと分かるように書く", async () => {
  await show(`<p role="alert"></p>
    <dialog><p role="log"></p><div inert><p role="status"></p></div></dialog>`);
  await tab.evaluate(() => {
    document.querySelector("dialog")!.showModal();
    for (const region of document.querySelectorAll("[role]")) region.textContent = "失敗";
  });
  expect(await announced(tab)).toEqual([
    "inert, not read: alert: 失敗",
    "log: 失敗",
    "inert, not read: status: 失敗",
  ]);
});
