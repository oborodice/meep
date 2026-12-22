import { afterEach, describe, expect, it } from "vitest";
import { quietPeriod } from "../../test/wait";
import {
  cardBodyOf,
  focusCard,
  focusCardRow,
  focusNeighbor,
  followCards,
  neighborFinder,
  rememberCardNeighbor,
  rememberNeighbor,
} from "./card-list-focus";

// 画面の中身(main)に、書く欄とカード(ID ごと)の入力欄を並べる。返すのは、書く欄と各カードの本文の入力欄。
// 行は、一覧と同じく、プログラムからだけ選べる(IncrementalList.svelte)
function page(ids: string[]): { form: HTMLTextAreaElement; cards: HTMLTextAreaElement[] } {
  const main = document.createElement("main");
  main.innerHTML =
    "<form><textarea></textarea></form><ul>" +
    ids
      .map(
        (id) =>
          `<li tabindex="-1"><article data-memo-id="${id}"><textarea></textarea></article></li>`,
      )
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

it("隣が、もう画面にないとき(ほかの画面に移った等)は、最初のカードの本文、なければ見出しを選ぶ", () => {
  rememberNeighbor(page(["a", "b"]).cards[0]);
  document.body.replaceChildren();
  const { cards: others } = page(["c", "d"]);
  focusNeighbor();
  expect(document.activeElement).toBe(others[0]);
  rememberNeighbor(others[0]);
  document.body.innerHTML = '<h1 tabindex="-1">ゴミ箱</h1><main></main>';
  focusNeighbor();
  expect(document.activeElement).toBe(document.querySelector("h1"));
});

it("メモの ID から、そのカードの本文を選ぶ。画面になければ、選べなかったと返す", () => {
  const { cards } = page(["a", "b"]);
  expect(focusCard("b")).toBe(true);
  expect(document.activeElement).toBe(cards[1]);
  expect(focusCard("c")).toBe(false);
  expect(document.activeElement).toBe(cards[1]);
});

it("カードが止めた所(inert)の中なら、選べなかったと返す", () => {
  const { cards } = page(["a"]);
  cards[0].closest("li")!.inert = true;
  expect(focusCard("a")).toBe(false);
});

it("メモの ID から、そのカードの行を選ぶ(本文の入力欄ではなく)。画面になければ、見出しを選ぶ", () => {
  const { cards } = page(["a", "b"]);
  focusCardRow("b");
  expect(document.activeElement).toBe(cards[1].closest("li"));
  document.body.insertAdjacentHTML("afterbegin", '<h1 tabindex="-1">全てのメモ</h1>');
  focusCardRow("c");
  expect(document.activeElement).toBe(document.querySelector("h1"));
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

describe("並べるメモが変わったとき(ほかの端末・タブで消された・来た)", () => {
  const ids = (...list: string[]) => list.map((id) => ({ id }));

  // 並べ始めてから(初めて並べるときは、何もしない)、並びを list に変えて、書き換える前に呼ぶ
  function follow(before: string[]) {
    let list = ids(...before);
    const run = followCards(() => list);
    run();
    return (...next: string[]) => {
      list = ids(...next);
      run();
    };
  }

  it("選んでいるカードが消えたら、消えた後に、隣のカードの本文を選ぶ", async () => {
    const { cards } = page(["a", "b", "c"]);
    const change = follow(["a", "b", "c"]);
    cards[1].focus();
    change("a", "c");
    cards[1].closest("li")!.remove();
    await expect.poll(() => document.activeElement).toBe(cards[2]);
  });

  it("確かめの画面(カードと同じ行の中)を開いていても、隣を選ぶ", async () => {
    const { cards } = page(["a", "b"]);
    const dialog = document.createElement("dialog");
    dialog.innerHTML = "<button>キャンセル</button>";
    cards[1].closest("li")!.append(dialog);
    dialog.showModal();
    const change = follow(["a", "b"]);
    change("a");
    cards[1].closest("li")!.remove();
    await expect.poll(() => document.activeElement).toBe(cards[0]);
  });

  it("隣のカードがなければ、書く欄を選ぶ", async () => {
    const { form, cards } = page(["a"]);
    const change = follow(["a"]);
    cards[0].focus();
    change();
    cards[0].closest("li")!.remove();
    await expect.poll(() => document.activeElement).toBe(form);
  });

  it("書く欄もなければ(ゴミ箱)、空の文言を選ぶ", async () => {
    const main = document.createElement("main");
    main.innerHTML = '<ul><li><article data-memo-id="a"><textarea></textarea></article></li></ul>';
    document.body.append(main);
    const change = follow(["a"]);
    main.querySelector("textarea")!.focus();
    change();
    main.innerHTML = '<p tabindex="-1" data-empty-message>ゴミ箱は空です。</p>';
    await expect.poll(() => document.activeElement).toBe(main.querySelector("p"));
  });

  it("行そのもの(スマホで追加したカード)を選んでいて消えたら、隣の行を選ぶ(本文を選ぶと、キーボードが出るため)", async () => {
    const { cards } = page(["a", "b"]);
    const [first, second] = cards.map((card) => card.closest("li")!);
    const change = follow(["a", "b"]);
    first.focus();
    change("b");
    first.remove();
    await expect.poll(() => document.activeElement).toBe(second);
  });

  it("行そのものを選んでいて、隣の行がなければ、書く欄ではなく空の文言を選ぶ", async () => {
    const main = document.createElement("main");
    main.innerHTML =
      '<form><textarea></textarea></form><ul><li tabindex="-1"><article data-memo-id="a"></article></li></ul>';
    document.body.append(main);
    const change = follow(["a"]);
    main.querySelector("li")!.focus();
    change();
    main.querySelector("ul")!.outerHTML =
      '<p tabindex="-1" data-empty-message>メモはまだありません。</p>';
    await expect.poll(() => document.activeElement).toBe(main.querySelector("p"));
  });

  it("選んでいないカードが消えても、選んでいる所はそのまま", async () => {
    const { cards } = page(["a", "b"]);
    const change = follow(["a", "b"]);
    cards[0].focus();
    change("a");
    cards[1].closest("li")!.remove();
    await quietPeriod();
    expect(document.activeElement).toBe(cards[0]);
  });

  it("空の文言を選んでいる間にメモが来たら、文言が一覧に替わった後に、最初のカードの本文を選ぶ", async () => {
    const main = document.createElement("main");
    main.innerHTML = '<p tabindex="-1" data-empty-message>ゴミ箱は空です。</p>';
    document.body.append(main);
    const change = follow([]);
    main.querySelector("p")!.focus();
    change("a");
    main.innerHTML = '<ul><li><article data-memo-id="a"><textarea></textarea></article></li></ul>';
    await expect.poll(() => document.activeElement).toBe(main.querySelector("textarea"));
  });

  it("初めて並べるとき(画面を移った)は、前の画面のカードを選んでいても、何もしない", async () => {
    const { cards } = page(["a"]);
    cards[0].focus();
    followCards(() => ids("b"))();
    cards[0].closest("li")!.remove();
    await quietPeriod();
    expect(document.activeElement).toBe(document.body);
  });
});

it("カード・書く欄の中の要素から、その本文の入力欄を返す。どちらの中でもなければ null", () => {
  const { form, cards } = page(["a"]);
  const button = cards[0].closest("article")!.appendChild(document.createElement("button"));
  expect(cardBodyOf(button)).toBe(cards[0]);
  expect(cardBodyOf(form.closest("form")!)).toBe(form);
  expect(cardBodyOf(document.body)).toBeNull();
});

it("隣を探すものは、呼んだときの並びで、次、なければ前のうち残るものを返す。覚えている隣は変えない", () => {
  const { form, cards } = page(["a", "b", "c"]);
  rememberNeighbor(cards[0]);
  const find = neighborFinder(cards[1]);
  expect(find()).toBe(cards[2]);
  cards[2].closest("li")!.remove();
  expect(find((other) => other.isConnected)).toBe(cards[0]);
  expect(find((other) => other === form)).toBe(form);
  focusNeighbor();
  expect(document.activeElement).toBe(cards[1]);
});
