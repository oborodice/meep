import { afterEach, expect, it } from "vitest";
import { focusCard, focusNeighbor, rememberCardNeighbor, rememberNeighbor } from "./trash-focus";

// 画面の中身(main)に、書く欄とカード(ID ごと)の入力欄を並べる。返すのは、書く欄と各カードの本文の入力欄
function page(ids: string[]): { form: HTMLTextAreaElement; cards: HTMLTextAreaElement[] } {
  const main = document.createElement("main");
  main.innerHTML =
    "<form><textarea></textarea></form><ul>" +
    ids
      .map((id) => `<li><article data-memo-id="${id}"><textarea></textarea></article></li>`)
      .join("") +
    "</ul>";
  document.body.append(main);
  const [form, ...cards] = main.querySelectorAll("textarea");
  return { form, cards };
}

afterEach(() => {
  document.body.replaceChildren();
});

it("隣は、次のカード。最後のカードなら前のカード", () => {
  const { cards } = page(["a", "b", "c"]);
  rememberNeighbor(cards[1]);
  focusNeighbor();
  expect(document.activeElement).toBe(cards[2]);
  rememberNeighbor(cards[2]);
  focusNeighbor();
  expect(document.activeElement).toBe(cards[1]);
});

it("カードが1枚だけなら、書く欄", () => {
  const { form, cards } = page(["a"]);
  rememberNeighbor(cards[0]);
  focusNeighbor();
  expect(document.activeElement).toBe(form);
});

it("隣がなければ(ゴミ箱の最後の1件)、消えた後に出る、空の文言を選ぶ", () => {
  const main = document.createElement("main");
  main.innerHTML = '<ul><li><article data-memo-id="a"><textarea></textarea></article></li></ul>';
  document.body.append(main);
  rememberNeighbor(main.querySelector("textarea")!);
  main.innerHTML = '<p tabindex="-1" data-empty-message>ゴミ箱は空です。</p>';
  focusNeighbor();
  expect(document.activeElement).toBe(main.querySelector("p"));
});

it("隣が、もう画面にないとき(消えた等)は、何も選ばない", () => {
  const { cards } = page(["a", "b"]);
  rememberNeighbor(cards[0]);
  cards[1].closest("li")!.remove();
  focusNeighbor();
  expect(document.activeElement).toBe(document.body);
});

it("メモの ID から、そのカードの本文を選ぶ。画面になければ、選べなかったと返す", () => {
  const { cards } = page(["a", "b"]);
  expect(focusCard("b")).toBe(true);
  expect(document.activeElement).toBe(cards[1]);
  expect(focusCard("c")).toBe(false);
  expect(document.activeElement).toBe(cards[1]);
});

it("メモの ID から、そのカードの隣を覚える。画面になければ、前に覚えた隣のまま", () => {
  const { cards } = page(["a", "b", "c"]);
  rememberCardNeighbor("b");
  focusNeighbor();
  expect(document.activeElement).toBe(cards[2]);
  rememberCardNeighbor("x");
  focusNeighbor();
  expect(document.activeElement).toBe(cards[2]);
  rememberNeighbor(cards[0]);
  rememberCardNeighbor("x");
  focusNeighbor();
  expect(document.activeElement).toBe(cards[1]);
});
