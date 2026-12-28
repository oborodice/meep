import { afterEach, expect, it, vi } from "vitest";
import { fakeTouchPointer } from "../../test/touch";
import { mayFocusTextField, screenKeyboardShown } from "./text-field";

// マウスが主の端末(PC)か。ふだんは本物のまま(テストのブラウザは PC)で、スマホのふりをするときだけ差し替える(fakeTouchPointer)
vi.mock("./pointer", { spy: true });

afterEach(() => {
  document.body.replaceChildren();
});

// 要素を置いて選ぶ
function focused(html: string): void {
  document.body.innerHTML = html;
  document.body.querySelector<HTMLElement>("*")!.focus();
}

it("マウスが主の端末(PC)では、どこを選んでいても、入力欄を選んでよい", () => {
  focused("<button>押す</button>");
  expect(mayFocusTextField()).toBe(true);
});

it.each([
  ["書く欄・カードの本文", "<textarea></textarea>"],
  ["カテゴリの名前", '<input type="text">'],
  ["パスフレーズ", '<input type="password">'],
])("指で触る端末では、入力欄(%s)を選んでいれば(キーボードが出ている)、選んでよい", (_, html) => {
  fakeTouchPointer();
  focused(html);
  expect(mayFocusTextField()).toBe(true);
});

it.each([
  ["ボタン", "<button>押す</button>"],
  ["カードの行", '<li tabindex="-1">メモ</li>'],
  ["サイドバーの引き出しのチェックボックス", '<input type="checkbox">'],
])("指で触る端末では、入力欄でない所(%s)を選んでいれば、選ばない", (_, html) => {
  fakeTouchPointer();
  focused(html);
  expect(mayFocusTextField()).toBe(false);
});

it("指で触る端末で、どこも選んでいなければ、選ばない", () => {
  fakeTouchPointer();
  expect(mayFocusTextField()).toBe(false);
});

it("画面のキーボードが出ているとみなすのは、指で触る端末で、入力欄を選んでいるときだけ", () => {
  focused("<textarea></textarea>");
  expect(screenKeyboardShown()).toBe(false);
  fakeTouchPointer();
  expect(screenKeyboardShown()).toBe(true);
  focused("<button>押す</button>");
  expect(screenKeyboardShown()).toBe(false);
});
