import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { scrollPageTo } from "../../test/scroll";
import { quietPeriod } from "../../test/wait";
import { fakeTouchPointer } from "../../test/touch";
import {
  contentStart,
  focusFirst,
  focusIfLost,
  nextOrPrevious,
  refocusRemovedRow,
} from "./lost-focus";

// マウスが主の端末(PC)か。ふだんは本物のまま(テストのブラウザは PC)で、スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("./pointer", { spy: true });

afterEach(() => {
  document.body.replaceChildren();
});

// ページの見出し(選べる)と、ボタンを1つずつ入れた行を並べる
function rows(n: number): HTMLElement[] {
  document.body.innerHTML =
    '<h1 tabindex="-1">見出し</h1><ul>' +
    Array.from({ length: n }, (_, i) => `<li><button>${i}</button></li>`).join("") +
    "</ul>";
  return [...document.querySelectorAll("li")];
}
const button = (row: HTMLElement) => row.querySelector("button");

it("次、なければ前のうち、残るもの", () => {
  const odd = (n: number) => n % 2 === 1;
  expect(nextOrPrevious([0, 1, 2, 3], 1, odd)).toBe(3);
  expect(nextOrPrevious([0, 1, 2, 3], 3, odd)).toBe(1);
  expect(nextOrPrevious([0, 1, 2], 1, odd)).toBeUndefined();
});

it("候補のうち、画面にある最初のものを選ぶ。どれもなければ、見出し", () => {
  const [first, second] = rows(2);
  first.remove();
  focusFirst(undefined, button(first), button(second));
  expect(document.activeElement).toBe(button(second));
  focusFirst(button(first));
  expect(document.activeElement).toBe(document.querySelector("h1"));
});

it("中身の始めは、中身の最初の入力欄、なければ空の文言(中身の外の入力欄は見ない)", () => {
  document.body.innerHTML =
    '<textarea>外</textarea><main><p tabindex="-1" data-empty-message>空</p></main>';
  expect(contentStart()).toBe(document.querySelector("[data-empty-message]"));
  document
    .querySelector("main")!
    .append(
      Object.assign(document.createElement("textarea"), { value: "一つ目" }),
      document.createElement("textarea"),
    );
  expect(contentStart()).toHaveProperty("value", "一つ目");
  document.body.innerHTML = "<main></main>";
  expect(contentStart()).toBeNull();
});

it("スマホでは、入力欄を選んでいなければ、中身の始めは、最初の行(カードの行)、なければ空の文言", () => {
  fakeTouchPointer();
  document.body.innerHTML =
    '<a href="#">メモへ移動</a><main><form><textarea></textarea></form><p tabindex="-1" data-empty-message>空</p></main>';
  document.querySelector("a")!.focus();
  expect(contentStart()).toBe(document.querySelector("[data-empty-message]"));
  document.querySelector("p")!.outerHTML =
    '<ul><li tabindex="-1">一つ目</li><li tabindex="-1">二つ目</li></ul>';
  expect(contentStart()).toHaveProperty("textContent", "一つ目");
  document.querySelector("textarea")!.focus();
  expect(contentStart()).toBe(document.querySelector("textarea"));
});

it("止めた所(inert)の中の候補は、選べないため飛ばす", () => {
  const [first, second] = rows(2);
  first.inert = true;
  focusFirst(button(first), button(second));
  expect(document.activeElement).toBe(button(second));
});

it("書き換えた後に、選択がページに落ちていたときだけ選ぶ(ほかが選び直したら、そのまま)", async () => {
  const [first, second] = rows(2);
  button(first)!.focus();
  const kept = focusIfLost(() => [button(second)]);
  await kept;
  expect(document.activeElement).toBe(button(first));
  const lost = focusIfLost(() => [button(second)]);
  button(first)!.blur();
  await lost;
  expect(document.activeElement).toBe(button(second));
});

it("選んでいる所を含む行が消えるなら、消えた後に、残る隣の行の中を選ぶ", async () => {
  const all = rows(3);
  button(all[1])!.focus();
  refocusRemovedRow(all, (row) => row !== all[1], button);
  all[1].remove();
  await expect.poll(() => document.activeElement).toBe(button(all[2]));
});

it("見出しを選んでも、ページは動かない(アプリでは、いつも見えている上の列にあるため)", () => {
  rows(1);
  const below = document.createElement("div");
  below.style.height = "3000px";
  document.body.append(below);
  onTestFinished(() => below.remove());
  scrollPageTo(1000);
  focusFirst();
  expect(document.activeElement?.tagName).toBe("H1");
  expect(window.scrollY).toBe(1000);
});

it("隣の行がなければ、消えた後に、代わりの所(なければ見出し)を選ぶ", async () => {
  const [only] = rows(1);
  button(only)!.focus();
  refocusRemovedRow([only], () => false, button);
  only.remove();
  await expect.poll(() => document.activeElement).toBe(document.querySelector("h1"));
});

it("選んでいる所が、消える行の中になければ、何もしない", async () => {
  const all = rows(2);
  button(all[1])!.focus();
  refocusRemovedRow(all, (row) => row !== all[0], button);
  all[0].remove();
  await quietPeriod();
  expect(document.activeElement).toBe(button(all[1]));
});

it("選んでいる所だけが消え、それを含む行は残るなら、何もしない(隣の行に移らない)", async () => {
  const all = rows(2);
  button(all[0])!.focus();
  refocusRemovedRow(all, () => true, button);
  button(all[0])!.remove();
  await quietPeriod();
  expect(document.activeElement).toBe(document.body);
});
