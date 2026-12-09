import { expect, it, onTestFinished, vi } from "vitest";
import { flushSync } from "svelte";
import { CardFocus } from "./card-focus.svelte";

// 本文の欄とボタンが入ったカードと、カードの外の欄を置き、見張りを付ける
function place() {
  const card = document.body.appendChild(document.createElement("article"));
  const textarea = card.appendChild(document.createElement("textarea"));
  const button = card.appendChild(document.createElement("button"));
  const outside = document.body.appendChild(document.createElement("input"));
  const onleave = vi.fn();
  const focus = new CardFocus(onleave);
  const stop = focus.attach(card);
  onTestFinished(() => {
    stop();
    card.remove();
    outside.remove();
  });
  return { focus, onleave, textarea, button, outside };
}

// 画面を閉じる
function closePage() {
  window.dispatchEvent(new PageTransitionEvent("pagehide"));
}

it("始めは選んでいない。カードの中を選ぶと、選んでいることにする", () => {
  const { focus, textarea } = place();
  expect(focus.selected).toBe(false);
  textarea.focus();
  flushSync();
  expect(focus.selected).toBe(true);
});

it("カードの外へ選択が移ったら、選んでいないことにし、離れたと知らせる", () => {
  const { focus, onleave, textarea, outside } = place();
  textarea.focus();
  outside.focus();
  flushSync();
  expect(focus.selected).toBe(false);
  expect(onleave).toHaveBeenCalledOnce();
});

it("どこも選ばずに離れた(何もない所を押した等)ときも、離れたと知らせる", () => {
  const { onleave, textarea } = place();
  textarea.focus();
  textarea.blur();
  expect(onleave).toHaveBeenCalledOnce();
});

it("カードの中で選択が移っても(本文からボタンへ)、離れたとはみなさない", () => {
  const { focus, onleave, textarea, button } = place();
  textarea.focus();
  button.focus();
  flushSync();
  expect(focus.selected).toBe(true);
  expect(onleave).not.toHaveBeenCalled();
});

it("ページそのものから離れたとき(ファイルを選ぶ画面・ほかのアプリ)は、離れたとはみなさず、選んだまま", () => {
  const { focus, onleave, textarea } = place();
  textarea.focus();
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  textarea.blur();
  flushSync();
  expect(focus.selected).toBe(true);
  expect(onleave).not.toHaveBeenCalled();
});

it("カードの中を選んだまま画面を閉じたら、離れたと知らせる", () => {
  const { onleave, button } = place();
  button.focus();
  closePage();
  expect(onleave).toHaveBeenCalledOnce();
});

it("カードの外を選んでいるときに画面を閉じても、知らせない(書いていたカードだけを片付ける)", () => {
  const { onleave, outside } = place();
  outside.focus();
  closePage();
  expect(onleave).not.toHaveBeenCalled();
});

it("見張りを止めたら、離れても閉じても知らせない", () => {
  const card = document.body.appendChild(document.createElement("article"));
  const textarea = card.appendChild(document.createElement("textarea"));
  onTestFinished(() => card.remove());
  const onleave = vi.fn();
  const stop = new CardFocus(onleave).attach(card);
  textarea.focus();
  stop();
  closePage();
  textarea.blur();
  expect(onleave).not.toHaveBeenCalled();
});
