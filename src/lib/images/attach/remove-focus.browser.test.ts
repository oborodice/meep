import { afterEach, expect, it } from "vitest";
import { focusAfterRemoval } from "./remove-focus";

// 本文の入力欄と、画像ごとの「×」を並べる(カードなら article、書く欄なら form の中)
function page(container: "article" | "form", count: number) {
  const root = document.createElement(container);
  root.innerHTML =
    "<textarea></textarea><ul>" +
    Array.from({ length: count }, () => "<li><button data-image-remove></button></li>").join("") +
    "</ul>";
  document.body.append(root);
  return {
    textarea: root.querySelector("textarea")!,
    buttons: [...root.querySelectorAll<HTMLElement>("button")],
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

it("次の画像の「×」。最後の画像なら、前の画像の「×」", () => {
  const { buttons } = page("article", 3);
  expect(focusAfterRemoval(buttons[1])).toBe(buttons[2]);
  expect(focusAfterRemoval(buttons[2])).toBe(buttons[1]);
});

it.each(["article", "form"] as const)("画像が1枚だけなら、本文の入力欄(%s の中)", (container) => {
  const { textarea, buttons } = page(container, 1);
  expect(focusAfterRemoval(buttons[0])).toBe(textarea);
});
