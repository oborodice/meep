import { afterEach, expect, it } from "vitest";
import { reserveBottom, reserveTop, reservedTop } from "./scroll-padding";

const root = document.documentElement;
const added: HTMLElement[] = [];

afterEach(() => {
  for (const element of added.splice(0)) element.remove();
  root.style.scrollPaddingTop = "";
  root.style.scrollPaddingBottom = "";
  scrollTo(0, 0);
});

// 高さのある箱を、ページの終わりに足す
function box(height: number, focusable = false): HTMLElement {
  const element = document.createElement(focusable ? "button" : "div");
  element.style.display = "block";
  element.style.height = `${height}px`;
  document.body.append(element);
  added.push(element);
  return element;
}

it("上で隠れる高さを、ページの scroll-padding-top にし、読み出せる。戻すと外す", () => {
  const release = reserveTop(56);
  expect(getComputedStyle(root).scrollPaddingTop).toBe("56px");
  expect(reservedTop()).toBe(56);
  release();
  expect(root.style.scrollPaddingTop).toBe("");
  expect(reservedTop()).toBe(0);
});

it("下で隠れる高さを、ページの scroll-padding-bottom と変数 --reserved-bottom にする。戻すと外す", () => {
  const release = reserveBottom(80);
  expect(getComputedStyle(root).scrollPaddingBottom).toBe("80px");
  expect(getComputedStyle(root).getPropertyValue("--reserved-bottom")).toBe("80px");
  release();
  expect(root.style.scrollPaddingBottom).toBe("");
  expect(getComputedStyle(root).getPropertyValue("--reserved-bottom")).toBe("");
});

// 選ぶ所は、見えているが、隠れる高さに掛かる所に置く(画面の外なら、ブラウザは真ん中まで動かし、高さを避けたか分からないため)
it("選んだ所が、上で隠れる高さに掛かっていれば、その下まで動かす(上の列の裏に止めない)", () => {
  reserveTop(56);
  box(500);
  const target = box(40, true);
  box(3000);
  scrollTo(0, 500 - 20);
  target.focus();
  expect(target.getBoundingClientRect().top).toBeGreaterThanOrEqual(56);
});

it("選んだ所が、下で隠れる高さに掛かっていれば、その上まで動かす(下の知らせの裏に止めない)", () => {
  reserveBottom(80);
  box(innerHeight - 60);
  const target = box(40, true);
  box(3000);
  target.focus();
  expect(target.getBoundingClientRect().bottom).toBeLessThanOrEqual(innerHeight - 80);
});

it("ページとは別にスクロールする所(広い画面のサイドバー)も、変数を使えば、下で隠れる高さの上まで動かす", () => {
  reserveBottom(80);
  const scroller = box(300);
  scroller.style.overflowY = "auto";
  scroller.style.scrollPaddingBottom = "var(--reserved-bottom)";
  const target = document.createElement("button");
  target.style.cssText = "display: block; height: 40px; margin: 240px 0 1000px";
  scroller.append(target);
  target.focus();
  expect(target.getBoundingClientRect().bottom).toBeLessThanOrEqual(
    scroller.getBoundingClientRect().bottom - 80,
  );
});
