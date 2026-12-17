import { afterEach, expect, it } from "vitest";
import { focusWhenVisible } from "./focus-when-visible";

// 選ぶボタン。hidden なら、見えない(選べない)状態で置く
function button(hidden: boolean): HTMLButtonElement {
  const element = document.createElement("button");
  element.style.visibility = hidden ? "hidden" : "visible";
  document.body.append(element);
  return element;
}

const frames = (count: number) =>
  new Promise<void>((resolve) => {
    const next = (left: number) =>
      left === 0 ? resolve() : requestAnimationFrame(() => next(left - 1));
    next(count);
  });

afterEach(() => {
  document.body.replaceChildren();
});

it("見えていれば、すぐ選ぶ", () => {
  const element = button(false);
  focusWhenVisible(element);
  expect(document.activeElement).toBe(element);
});

it("見えていなければ、見えるようになってから選ぶ", async () => {
  const element = button(true);
  focusWhenVisible(element);
  await frames(3);
  expect(document.activeElement).not.toBe(element);
  element.style.visibility = "visible";
  await frames(2);
  expect(document.activeElement).toBe(element);
});

it("やめたら、後で見えるようになっても選ばない", async () => {
  const element = button(true);
  const stop = focusWhenVisible(element);
  await frames(2);
  stop();
  element.style.visibility = "visible";
  await frames(3);
  expect(document.activeElement).not.toBe(element);
});
