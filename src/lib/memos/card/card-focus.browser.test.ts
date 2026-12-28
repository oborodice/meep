import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import FocusedCard from "../../../test/FocusedCard.svelte";
import { allowFocusLoss } from "../../../test/focus-guard";
import { queuedDone } from "../../../test/wait";
import { CardFocus } from "./card-focus.svelte";

// 離れたときの処理は、選択が外れた知らせが済んでから行うため、確かめる前に queuedDone で待つ。
// 本文の欄とボタンが入ったカード(一覧の行で包む)と、カードの外の欄を置き、見張りを付ける
function place() {
  const row = document.body.appendChild(document.createElement("li"));
  row.tabIndex = -1;
  const card = row.appendChild(document.createElement("article"));
  const textarea = card.appendChild(document.createElement("textarea"));
  const button = card.appendChild(document.createElement("button"));
  const outside = document.body.appendChild(document.createElement("input"));
  const onleave = vi.fn();
  const focus = new CardFocus(onleave);
  const stop = focus.attach(card);
  onTestFinished(() => {
    stop();
    row.remove();
    outside.remove();
  });
  return { row, card, focus, onleave, textarea, button, outside };
}

// 画面を閉じる
function closePage() {
  window.dispatchEvent(new PageTransitionEvent("pagehide"));
}

it("始めは選んでいない。カードの中を選ぶと、選んでいることにする", () => {
  const { focus, textarea } = place();
  expect(focus.selected).toBe(false);
  textarea.focus();
  expect(focus.selected).toBe(true);
});

it("カードの外へ選択が移ったら、選んでいないことにし、離れたと知らせる", async () => {
  const { focus, onleave, textarea, outside } = place();
  textarea.focus();
  outside.focus();
  await queuedDone();
  expect(focus.selected).toBe(false);
  expect(onleave).toHaveBeenCalledOnce();
});

it("どこも選ばずに離れた(何もない所を押した等)ときも、離れたと知らせる", async () => {
  const { onleave, textarea } = place();
  textarea.focus();
  textarea.blur();
  await queuedDone();
  expect(onleave).toHaveBeenCalledOnce();
});

it("カードの中で選択が移っても(本文からボタンへ)、離れたとはみなさない", async () => {
  const { focus, onleave, textarea, button } = place();
  textarea.focus();
  button.focus();
  await queuedDone();
  expect(focus.selected).toBe(true);
  expect(onleave).not.toHaveBeenCalled();
});

it("カードの画像を外して出た「元に戻す」へ移っても、離れたとはみなさない。そこからほかへ移るか、ほかのメモのものなら、離れたとみなす", async () => {
  const { card, focus, onleave, textarea, outside } = place();
  card.dataset.memoId = "a";
  const undo = document.body.appendChild(document.createElement("button"));
  onTestFinished(() => undo.remove());
  undo.dataset.undoRemoved = "a";
  textarea.focus();
  undo.focus();
  await queuedDone();
  expect(focus.selected).toBe(true);
  outside.focus();
  await queuedDone();
  expect(focus.selected).toBe(false);
  expect(onleave).toHaveBeenCalledOnce();

  undo.dataset.undoRemoved = "b";
  textarea.focus();
  undo.focus();
  await queuedDone();
  expect(focus.selected).toBe(false);
});

it("削除したほかのメモの「元に戻す」へ移っても、押し終えてほかを選ぶまでは、離れたとはみなさない(空のカードが先に消えて、知らせが替わらないように)", async () => {
  const { focus, onleave, textarea, outside } = place();
  const undo = document.body.appendChild(document.createElement("button"));
  onTestFinished(() => undo.remove());
  undo.dataset.undoTrash = "";
  textarea.focus();
  undo.focus();
  await queuedDone();
  expect(focus.selected).toBe(true);
  outside.focus();
  await queuedDone();
  expect(onleave).toHaveBeenCalledOnce();
});

it.each([
  ["カードの画像を外して出た", "undoRemoved"],
  ["削除したほかのメモの", "undoTrash"],
] as const)(
  "%s「元に戻す」を選んだまま画面を閉じたら、カードの中を選んでいたときと同じく、離れたと知らせる",
  (_, mark) => {
    const { card, onleave, textarea } = place();
    card.dataset.memoId = "a";
    const undo = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => undo.remove());
    undo.dataset[mark] = "a";
    textarea.focus();
    undo.focus();
    closePage();
    expect(onleave).toHaveBeenCalledOnce();
  },
);

it.each([
  ["どこも選ばずに離れたら(何もない所を押した等)、離れたとみなす", false],
  ["押して消えたら、離れたとはみなさない(戻した画像を選び直すため)", true],
])("カードの画像を外して出た「元に戻す」から、%s", async (_, pressed) => {
  const { card, onleave, textarea } = place();
  card.dataset.memoId = "a";
  const undo = document.body.appendChild(document.createElement("button"));
  undo.dataset.undoRemoved = "a";
  textarea.focus();
  undo.focus();
  await queuedDone();
  if (pressed) allowFocusLoss();
  undo.blur();
  if (pressed) undo.remove();
  await queuedDone();
  undo.remove();
  expect(onleave).toHaveBeenCalledTimes(pressed ? 0 : 1);
});

describe("カードの行に選択が移ったとき", () => {
  it.each([
    ["ほかの所を選んだら", ({ outside }: ReturnType<typeof place>) => outside.focus()],
    ["どこも選ばなくなったら", ({ row }: ReturnType<typeof place>) => row.blur()],
    ["画面を閉じたら", closePage],
  ])("離れたとはみなさず、選んだまま。行から%s、離れたと知らせる", async (_, leaveRow) => {
    const placed = place();
    placed.textarea.focus();
    placed.row.focus();
    await queuedDone();
    expect(placed.focus.selected).toBe(true);
    expect(placed.onleave).not.toHaveBeenCalled();
    leaveRow(placed);
    await queuedDone();
    expect(placed.onleave).toHaveBeenCalledOnce();
  });

  it("前からカードを選んでいなければ、選んだことにせず、離れても閉じても知らせない", async () => {
    const { focus, onleave, row, outside } = place();
    row.focus();
    expect(focus.selected).toBe(false);
    closePage();
    outside.focus();
    await queuedDone();
    expect(onleave).not.toHaveBeenCalled();
  });

  it("離れたことにしたら(leave)、行を選んだままでも知らせ、その後に行から離れても、もう知らせない", async () => {
    const { focus, onleave, textarea, row, outside } = place();
    textarea.focus();
    row.focus();
    focus.leave();
    expect(focus.selected).toBe(false);
    expect(onleave).toHaveBeenCalledOnce();
    outside.focus();
    await queuedDone();
    expect(onleave).toHaveBeenCalledOnce();
  });
});

it("ページそのものから離れたとき(ファイルを選ぶ画面・ほかのアプリ)は、離れたとはみなさず、選んだまま", async () => {
  const { focus, onleave, textarea } = place();
  textarea.focus();
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  textarea.blur();
  await queuedDone();
  expect(focus.selected).toBe(true);
  expect(onleave).not.toHaveBeenCalled();
});

it("重ねて出す画面(モーダルの dialog。画像を大きく見る画面等)へ移っても、離れたとはみなさず、選んだまま", async () => {
  const { focus, onleave, textarea } = place();
  const dialog = document.body.appendChild(document.createElement("dialog"));
  dialog.appendChild(document.createElement("button"));
  onTestFinished(() => dialog.remove());
  textarea.focus();
  dialog.showModal();
  await queuedDone();
  expect(focus.selected).toBe(true);
  expect(onleave).not.toHaveBeenCalled();
});

it("dialog を閉じても選択がカードに戻らず、カードの外が選ばれたら、離れたと知らせる", async () => {
  const { focus, onleave, textarea, outside } = place();
  const dialog = document.body.appendChild(document.createElement("dialog"));
  onTestFinished(() => dialog.remove());
  textarea.focus();
  dialog.showModal();
  await queuedDone();
  // 開いたときに選んでいた所を選べなくし、閉じたときに、ブラウザが選択を戻せないようにする
  textarea.disabled = true;
  dialog.close();
  outside.focus();
  await queuedDone();
  expect(focus.selected).toBe(false);
  expect(onleave).toHaveBeenCalledOnce();
});

describe("アプリがカードを止めて(inert)、選択をほかへ移したとき", () => {
  // カードを選んでから、囲みごと止めて、カードの外の欄を選ぶ。返す resume は、止めるのを終える
  async function stopped() {
    const placed = place();
    const wrapper = document.createElement("div");
    placed.card.replaceWith(wrapper);
    wrapper.append(placed.card);
    onTestFinished(() => wrapper.remove());
    placed.textarea.focus();
    wrapper.inert = true;
    placed.outside.focus();
    await queuedDone();
    return { ...placed, resume: () => (wrapper.inert = false) };
  }

  it("離れたとはみなさず、選んだまま", async () => {
    const { focus, onleave } = await stopped();
    expect(focus.selected).toBe(true);
    expect(onleave).not.toHaveBeenCalled();
  });

  it("画面を閉じても、知らせない(更新するための読み込み直しで、書き直す途中のメモを消さないように)", async () => {
    const { onleave } = await stopped();
    closePage();
    expect(onleave).not.toHaveBeenCalled();
  });

  it("止めるのが終わり、カードに選択を戻してから離れたら、知らせる", async () => {
    const { focus, onleave, textarea, outside, resume } = await stopped();
    resume();
    textarea.focus();
    await queuedDone();
    expect(onleave).not.toHaveBeenCalled();
    outside.focus();
    await queuedDone();
    expect(focus.selected).toBe(false);
    expect(onleave).toHaveBeenCalledOnce();
  });

  it("止めるのが終わっても選択が戻らず、カードの外が選ばれたら、知らせる", async () => {
    const { focus, onleave, outside, resume } = await stopped();
    outside.blur();
    resume();
    outside.focus();
    await queuedDone();
    expect(focus.selected).toBe(false);
    expect(onleave).toHaveBeenCalledOnce();
  });
});

it("いったん外れても、すぐにカードの中へ選択が戻れば(知らせが済む前に)、離れたとはみなさない", async () => {
  const { focus, onleave, textarea } = place();
  textarea.focus();
  textarea.blur();
  textarea.focus();
  await queuedDone();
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

it("見張りを止めたら、離れても閉じても知らせない", async () => {
  const card = document.body.appendChild(document.createElement("article"));
  const textarea = card.appendChild(document.createElement("textarea"));
  const outside = document.body.appendChild(document.createElement("input"));
  onTestFinished(() => {
    card.remove();
    outside.remove();
  });
  const onleave = vi.fn();
  const stop = new CardFocus(onleave).attach(card);
  textarea.focus();
  stop();
  closePage();
  textarea.blur();
  outside.focus();
  await queuedDone();
  expect(onleave).not.toHaveBeenCalled();
});

// ゴミ箱に入れた等で、選んだままのカードを Svelte が片付けるとき。ブラウザは、片付ける最中に選択が外れたと知らせる
it("選んだままのカードを片付けても、エラーにせず、離れたとも知らせない(カードごと消え、片付けるものがない)", async () => {
  // 知らせを受ける処理の中のエラーは、呼んだ側には届かず、ページのエラーになる
  const errors: unknown[] = [];
  const onerror = (e: ErrorEvent) => {
    errors.push(e.error);
    e.preventDefault();
  };
  window.addEventListener("error", onerror);
  onTestFinished(() => window.removeEventListener("error", onerror));
  const onleave = vi.fn();
  const { rerender } = await render(FocusedCard, { focus: new CardFocus(onleave), shown: true });
  (page.getByRole("button", { name: "カードのボタン" }).element() as HTMLElement).focus();
  await rerender({ shown: false });
  await queuedDone();
  expect(errors).toEqual([]);
  expect(onleave).not.toHaveBeenCalled();
});
