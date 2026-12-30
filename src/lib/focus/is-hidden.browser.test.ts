import { expect, it, onTestFinished, vi } from "vitest";
import { isHidden } from "./is-hidden";

function link(style = ""): HTMLElement {
  const element = document.body.appendChild(document.createElement("a"));
  onTestFinished(() => element.remove());
  element.textContent = "全てのメモ";
  element.style.cssText = style;
  return element;
}

it.each([
  ["見えている", "", false],
  ["display で消した", "display: none", true],
  ["visibility で隠した", "visibility: hidden", true],
])("%s要素", (_, style, hidden) => {
  expect(isHidden(link(style))).toBe(hidden);
});

it("visibilityProperty を知らないブラウザ(Chrome 120)でも、visibility で隠した要素が分かる", () => {
  const { checkVisibility } = Element.prototype;
  vi.spyOn(Element.prototype, "checkVisibility").mockImplementation(function (
    this: Element,
    options,
  ) {
    return checkVisibility.call(this, { ...options, visibilityProperty: undefined });
  });
  expect(isHidden(link("visibility: hidden"))).toBe(true);
});

it("調べられないブラウザ(Safari 17.4 より前)では、見えているとみなす", () => {
  const element = link("visibility: hidden");
  Object.defineProperty(element, "checkVisibility", { value: undefined });
  expect(isHidden(element)).toBe(false);
});
