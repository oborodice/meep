import { expect, it } from "vitest";
import { isImeKey } from "./ime";

function key(init: { isComposing?: boolean; keyCode?: number }): KeyboardEvent {
  return { isComposing: false, keyCode: 13, ...init } as KeyboardEvent;
}

it("変換中のキーは、変換のためのもの", () => {
  expect(isImeKey(key({ isComposing: true }))).toBe(true);
});

it("変換を終えた後のキーでも、keyCode が 229 なら変換のためのもの(Safari は先に変換を終える)", () => {
  expect(isImeKey(key({ keyCode: 229 }))).toBe(true);
});

it("ふつうのキーは、変換のためのものではない", () => {
  expect(isImeKey(key({}))).toBe(false);
});
