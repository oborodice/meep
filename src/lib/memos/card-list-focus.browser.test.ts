import { afterEach, describe, expect, it, vi } from "vitest";
import { expectCollected } from "../../test/chromium";
import { quietPeriod } from "../../test/wait";
import { fakeTouchPointer } from "../../test/touch";
import {
  bodyOrPicker,
  bodyOrRow,
  cardBodyOf,
  focusCard,
  focusCardImage,
  focusCardRow,
  focusCardRowOrNeighborIfLost,
  focusNeighbor,
  focusNeighborRowIfLost,
  followCards,
  hasCard,
  neighborFinder,
  rememberCardNeighbor,
  rememberNeighbor,
} from "./card-list-focus";

// マウスが主の端末(PC)か。ふだんは本物のまま(テストのブラウザは PC)で、スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("../focus/pointer", { spy: true });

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

// ゴミ箱の画面。書く欄はなく、カードの本文は読むだけ
function trashPage(ids: string[]): HTMLTextAreaElement[] {
  const { form, cards } = page(ids);
  form.closest("form")!.remove();
  for (const card of cards) card.readOnly = true;
  return cards;
}

const rowOf = (textarea: HTMLElement) => textarea.closest("li");

// カードの本文の後ろに、ボタンを足す(カードの中の、入力欄でない所)
function buttonIn(textarea: HTMLElement): HTMLButtonElement {
  return textarea.closest("article")!.appendChild(document.createElement("button"));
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

it("隣が、もう画面にないとき(ほかの画面に移った等)は、最初のカードの、本文ではなく行、なければ見出しを選ぶ", () => {
  rememberNeighbor(page(["a", "b"]).cards[0]);
  document.body.replaceChildren();
  const { cards: others } = page(["c", "d"]);
  focusNeighbor();
  expect(document.activeElement).toBe(rowOf(others[0]));
  rememberNeighbor(others[0]);
  document.body.innerHTML = '<h1 tabindex="-1">ゴミ箱</h1><main></main>';
  focusNeighbor();
  expect(document.activeElement).toBe(document.querySelector("h1"));
});

it("離れた一覧を、メモリに残さない", async () => {
  // 一覧を持つものを、テストの側に残さない
  const list = (() => {
    rememberNeighbor(page(["a", "b"]).cards[0]);
    return new WeakRef(document.querySelector("main")!);
  })();
  document.body.replaceChildren();
  await expectCollected(list);
});

describe("「元に戻す」が、押さずに消えたとき", () => {
  // 選んでいたボタンが消える。本物と同じく、消える前に呼び、消えるのと同時に一覧も変える
  function removeUndo(changeList: () => void = () => {}) {
    const undo = document.body.appendChild(document.createElement("button"));
    undo.focus();
    focusNeighborRowIfLost();
    undo.remove();
    changeList();
  }

  it("覚えておいた隣の、本文ではなく行を選ぶ(押そうとしたキーで、隣のメモを書き換えないように)", async () => {
    const { cards } = page(["a", "b"]);
    rememberNeighbor(cards[0]);
    removeUndo();
    await expect.poll(() => document.activeElement).toBe(rowOf(cards[1]));
  });

  it("最後のカードがほかで戻されて、空の文言が一覧に替わったら、書く欄ではなく、戻ったカードの行を選ぶ", async () => {
    const { cards } = page(["a"]);
    rememberNeighbor(cards[0]);
    const list = document.querySelector("ul")!;
    const empty = document.createElement("p");
    empty.tabIndex = -1;
    empty.dataset.emptyMessage = "";
    list.replaceWith(empty);
    removeUndo(() => empty.replaceWith(list));
    await expect.poll(() => document.activeElement).toBe(rowOf(cards[0]));
  });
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

it("メモの ID から、そのカードが画面に描画してあるかを返す", () => {
  page(["a", "b"]);
  expect(hasCard("b")).toBe(true);
  expect(hasCard("c")).toBe(false);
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

  it.each([
    ["本文", (card: HTMLElement) => card],
    ["ボタン", buttonIn],
  ])(
    "カードの%sを選んでいて消えたら、消えた後に、隣のカードの行を選ぶ(打ち続けたキーで、隣のメモを書き換えないように)",
    async (_, within) => {
      const { cards } = page(["a", "b", "c"]);
      const change = follow(["a", "b", "c"]);
      within(cards[1]).focus();
      change("a", "c");
      rowOf(cards[1])!.remove();
      await expect.poll(() => document.activeElement).toBe(rowOf(cards[2]));
    },
  );

  it("本文が読むだけなら(ゴミ箱)、隣のカードの本文を選ぶ", async () => {
    const cards = trashPage(["a", "b", "c"]);
    const change = follow(["a", "b", "c"]);
    cards[1].focus();
    change("a", "c");
    rowOf(cards[1])!.remove();
    await expect.poll(() => document.activeElement).toBe(cards[2]);
  });

  it("確かめの画面(カードと同じ行の中)を開いていても、隣を選ぶ", async () => {
    const cards = trashPage(["a", "b"]);
    const dialog = document.createElement("dialog");
    dialog.innerHTML = "<button>キャンセル</button>";
    cards[1].closest("li")!.append(dialog);
    dialog.showModal();
    const change = follow(["a", "b"]);
    change("a");
    cards[1].closest("li")!.remove();
    await expect.poll(() => document.activeElement).toBe(cards[0]);
  });

  it("隣のカードがなければ、書く欄ではなく、空の文言を選ぶ", async () => {
    const { cards } = page(["a"]);
    const change = follow(["a"]);
    cards[0].focus();
    change();
    cards[0].closest("ul")!.outerHTML =
      '<p tabindex="-1" data-empty-message>メモはまだありません。</p>';
    await expect.poll(() => document.activeElement).toBe(document.querySelector("p"));
  });

  it.each([
    ["行", "", "li"],
    ["本文(ゴミ箱で、読むだけのとき)", "readonly", "li textarea"],
  ])(
    "隣のカードがなく、消えたのと同時に別のメモが来たら、来たカードの%sを選ぶ",
    async (_, readonly, selected) => {
      const { cards } = page(["a"]);
      const change = follow(["a"]);
      cards[0].focus();
      change("b");
      rowOf(cards[0])!.outerHTML =
        `<li tabindex="-1"><article data-memo-id="b"><textarea ${readonly}></textarea></article></li>`;
      await expect.poll(() => document.activeElement).toBe(document.querySelector(selected));
    },
  );

  it("行そのものを選んでいて消えたら、本文が読むだけでも(ゴミ箱)、隣の行を選ぶ", async () => {
    const cards = trashPage(["a", "b"]);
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

  it.each([
    ["行を選ぶ(打ち続けたキーで、来たメモを書き換えないように)", "", "li"],
    ["本文が読むだけなら(ゴミ箱)、本文を選ぶ", "readonly", "textarea"],
  ])(
    "空の文言を選んでいる間にメモが来たら、文言が一覧に替わった後に、最初のカードの%s",
    async (_, readonly, selected) => {
      const main = document.createElement("main");
      main.innerHTML = '<p tabindex="-1" data-empty-message>メモはまだありません。</p>';
      document.body.append(main);
      const change = follow([]);
      main.querySelector("p")!.focus();
      change("a");
      main.innerHTML = `<ul><li tabindex="-1"><article data-memo-id="a"><textarea ${readonly}></textarea></article></li></ul>`;
      await expect.poll(() => document.activeElement).toBe(main.querySelector(selected));
    },
  );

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

describe("指で触る端末(スマホ)で、入力欄を選んでいなかったとき(本文を選ぶと、キーボードが出るため)", () => {
  const ids = (...list: string[]) => list.map((id) => ({ id }));

  // 並べ始めてから、並びを next に変えて、書き換える前に呼ぶ
  function change(before: string[], next: string[]) {
    let list = ids(...before);
    const run = followCards(() => list);
    run();
    list = ids(...next);
    run();
  }

  it("覚えておいた隣は、本文ではなく、その行を選ぶ", () => {
    fakeTouchPointer();
    const { cards } = page(["a", "b"]);
    rememberNeighbor(cards[0]);
    focusNeighbor();
    expect(document.activeElement).toBe(rowOf(cards[1]));
  });

  it("隣が書く欄なら(最後のカードを消した)、書く欄ではなく、空の文言を選ぶ", () => {
    fakeTouchPointer();
    const main = document.createElement("main");
    main.innerHTML =
      '<form><textarea></textarea></form><ul><li tabindex="-1"><article data-memo-id="a"><textarea></textarea></article></li></ul>';
    document.body.append(main);
    rememberNeighbor(main.querySelector("article textarea")!);
    main.querySelector("ul")!.outerHTML =
      '<p tabindex="-1" data-empty-message>メモはまだありません。</p>';
    focusNeighbor();
    expect(document.activeElement).toBe(main.querySelector("p"));
  });

  it("メモの ID から、本文ではなく、そのカードの行を選ぶ", () => {
    fakeTouchPointer();
    const { cards } = page(["a", "b"]);
    expect(focusCard("b")).toBe(true);
    expect(document.activeElement).toBe(rowOf(cards[1]));
  });

  it("選んでいるカードのボタンが、カードごと消えたら、本文が読むだけでも(ゴミ箱)、隣の行を選ぶ", async () => {
    fakeTouchPointer();
    const cards = trashPage(["a", "b", "c"]);
    buttonIn(cards[1]).focus();
    change(["a", "b", "c"], ["a", "c"]);
    rowOf(cards[1])!.remove();
    await expect.poll(() => document.activeElement).toBe(rowOf(cards[2]));
  });

  it("本文を選んでいても(キーボードが出ている)、隣のカードの本文ではなく、行を選ぶ", async () => {
    fakeTouchPointer();
    const { cards } = page(["a", "b"]);
    cards[0].focus();
    change(["a", "b"], ["b"]);
    rowOf(cards[0])!.remove();
    await expect.poll(() => document.activeElement).toBe(rowOf(cards[1]));
  });

  it("本文が読むだけの欄を選んでいたなら(ゴミ箱)、隣のカードの本文を選ぶ", async () => {
    fakeTouchPointer();
    const cards = trashPage(["a", "b"]);
    cards[0].focus();
    change(["a", "b"], ["b"]);
    rowOf(cards[0])!.remove();
    await expect.poll(() => document.activeElement).toBe(cards[1]);
  });

  it("空の文言を選んでいる間にメモが来たら、本文が読むだけでも(ゴミ箱)、最初のカードの行を選ぶ", async () => {
    fakeTouchPointer();
    const main = document.createElement("main");
    main.innerHTML = '<p tabindex="-1" data-empty-message>ゴミ箱は空です。</p>';
    document.body.append(main);
    main.querySelector("p")!.focus();
    change([], ["a"]);
    main.innerHTML =
      '<ul><li tabindex="-1"><article data-memo-id="a"><textarea readonly></textarea></article></li></ul>';
    await expect.poll(() => document.activeElement).toBe(main.querySelector("li"));
  });
});

it("カードの画像を選び、選べたかを返す(ほかのカードの画像・もうない画像は選ばない)", () => {
  const { cards } = page(["a", "b"]);
  const image = buttonIn(cards[0]);
  const item = document.createElement("div");
  item.dataset.image = "i1";
  image.replaceWith(item);
  item.append(image);
  expect(focusCardImage("b", "i1")).toBe(false);
  expect(focusCardImage("a", "i2")).toBe(false);
  expect(focusCardImage("a", "i1")).toBe(true);
  expect(document.activeElement).toBe(image);
});

it.each([
  ["カードが残れば、その行", ["a", "b", "c"], 1],
  ["カードも消えれば、隣の行", ["a", "c"], 2],
])("選んでいる知らせのボタンが消えたら、%sを選ぶ", async (_, left, chosen) => {
  const { cards } = page(["a", "b", "c"]);
  const button = document.body.appendChild(document.createElement("button"));
  button.focus();
  focusCardRowOrNeighborIfLost("b");
  button.remove();
  if (!left.includes("b")) rowOf(cards[1])!.remove();
  await expect.poll(() => document.activeElement).toBe(rowOf(cards[chosen]));
});

it("選んでいる知らせのボタンが消えたら、そのメモのカードが初めからなければ(ほかの画面にいる)、前に覚えた隣ではなく、最初のカードの行を選ぶ", async () => {
  const { cards } = page(["a", "b", "c"]);
  rememberNeighbor(cards[1]);
  const button = document.body.appendChild(document.createElement("button"));
  button.focus();
  focusCardRowOrNeighborIfLost("none");
  button.remove();
  await expect.poll(() => document.activeElement).toBe(rowOf(cards[0]));
});

it("本文を選ぶ代わりの所は、入力欄を選んでよければ本文、よくなければ、そのカードの行(書く欄には行がない)", () => {
  const { form, cards } = page(["a"]);
  expect(bodyOrRow(cards[0], true)).toBe(cards[0]);
  expect(bodyOrRow(cards[0], false)).toBe(cards[0].closest("li"));
  expect(bodyOrRow(form, false)).toBeNull();
});

it("カード・書く欄が残るときに本文を選ぶ代わりの所は、同じカード・書く欄の「画像を添付」、なければ(ゴミ箱のカード)行", () => {
  const { form, cards } = page(["a", "b"]);
  const pickerAfter = (textarea: HTMLElement) => {
    const picker = document.createElement("button");
    picker.dataset.imagePick = "";
    textarea.after(picker);
    return picker;
  };
  const formPicker = pickerAfter(form);
  const picker = pickerAfter(cards[0]);
  expect(bodyOrPicker(cards[0], true)).toBe(cards[0]);
  expect(bodyOrPicker(cards[0], false)).toBe(picker);
  expect(bodyOrPicker(cards[1], false)).toBe(cards[1].closest("li"));
  expect(bodyOrPicker(form, false)).toBe(formPicker);
});
