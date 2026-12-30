import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { reserveTop } from "../focus/scroll-padding";
import { allowFocusLoss } from "../../test/focus-guard";
import { scrollPageTo } from "../../test/scroll";
import { rowInUse, topInView, topRow } from "./rows-in-view";

const ROW = 100;
const FIELD = 200;
// 上の列の代わりに、ページの上で隠れる高さ
const HEADER = 50;
const ROWS = 40;

let list: HTMLUListElement;
let form: HTMLFormElement;
let field: HTMLTextAreaElement;
let button: HTMLButtonElement;
const row = (i: number) => list.children[i] as HTMLElement;

// 書く欄の代わりの欄の下に、選べる行を並べる
beforeEach(() => {
  form = document.createElement("form");
  form.style.height = `${FIELD}px`;
  field = document.createElement("textarea");
  button = document.createElement("button");
  form.append(field, button);
  list = document.createElement("ul");
  for (let i = 0; i < ROWS; i++) {
    const item = document.createElement("li");
    item.tabIndex = -1;
    item.style.height = `${ROW}px`;
    list.append(item);
  }
  document.body.prepend(form, list);
  const release = reserveTop(HEADER);
  onTestFinished(() => {
    release();
    form.remove();
    list.remove();
  });
  // 選んでいた行・欄ごと片付けるため
  allowFocusLoss();
});

// i 番目の行が、上の列の下に、visible だけ出る所までスクロールする
const scrollToRow = (i: number, visible: number) => {
  const end = row(i).getBoundingClientRect().bottom + window.scrollY;
  scrollPageTo(end - HEADER - visible);
};

describe("見えている一番上の行(topRow)", () => {
  it("上の列の裏から、少しでも出ている行", () => {
    scrollToRow(5, 1);
    expect(topRow(list)).toBe(row(5));
  });

  it("上の列の裏にすっかり隠れた行は、数えない", () => {
    scrollToRow(5, 0);
    expect(topRow(list)).toBe(row(6));
  });
});

it("一覧の上の端が、上の列の裏に入るまで、見えているとする(topInView)", () => {
  expect(topInView(list)).toBe(true);
  scrollToRow(0, ROW - 1);
  expect(topInView(list)).toBe(false);
});

describe("使っている行(rowInUse)", () => {
  it("何も選んでいなければ、見えている一番上の行", () => {
    scrollToRow(5, 40);
    expect(rowInUse(list)).toBe(row(5));
  });

  it("行の中を選んでいれば、その行", () => {
    scrollToRow(5, 40);
    row(7).focus({ preventScroll: true });
    expect(rowInUse(list)).toBe(row(7));
  });

  it("選んでいる行が画面の外なら(上・下)、見えている一番上の行", () => {
    row(0).focus({ preventScroll: true });
    scrollToRow(5, 40);
    expect(rowInUse(list)).toBe(row(5));
    row(ROWS - 1).focus({ preventScroll: true });
    expect(rowInUse(list)).toBe(row(5));
    // 上の列の裏に、すっかり隠れた行
    row(4).focus({ preventScroll: true });
    scrollToRow(5, ROW);
    expect(rowInUse(list)).toBe(row(5));
  });

  it("ページの頭にいれば、行の中を選んでいるときだけ、その行。行そのもの(アプリが選ぶ)・何も選んでいないときは、なし", () => {
    expect(rowInUse(list)).toBeUndefined();
    row(1).focus({ preventScroll: true });
    expect(rowInUse(list)).toBeUndefined();
    const button = document.createElement("button");
    row(1).append(button);
    button.focus({ preventScroll: true });
    expect(rowInUse(list)).toBe(row(1));
  });

  it("ページの頭にいて、画面の外の行の中を選んでいれば、見えている一番上の行", () => {
    const button = document.createElement("button");
    row(ROWS - 1).append(button);
    button.focus({ preventScroll: true });
    expect(rowInUse(list)).toBe(row(0));
  });

  it("書きかけのある書く欄の中(入力欄・ボタン)を選んでいれば、なし。書く欄が画面の外なら、見えている一番上の行", () => {
    form.dataset.halfWritten = "true";
    for (const inside of [field, button]) {
      scrollPageTo(30);
      inside.focus({ preventScroll: true });
      expect(rowInUse(list)).toBeUndefined();
      scrollToRow(5, 40);
      expect(rowInUse(list)).toBe(row(5));
    }
  });

  it("書きかけがなければ、書く欄を選んでいるだけでは、見えている一番上の行", () => {
    scrollPageTo(30);
    field.focus({ preventScroll: true });
    expect(rowInUse(list)).toBe(row(0));
  });

  it("書きかけがあっても、書く欄を選んでいなければ、見えている一番上の行", () => {
    form.dataset.halfWritten = "true";
    scrollPageTo(30);
    expect(rowInUse(list)).toBe(row(0));
  });
});
