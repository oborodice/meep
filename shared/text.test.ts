import { describe, expect, it } from "vitest";
import { isBlank } from "./text";

describe("isBlank", () => {
  it("空白・改行だけなら空とみなす", () => {
    expect(isBlank("")).toBe(true);
    expect(isBlank(" \n\t　")).toBe(true);
  });

  it("文字が1つでもあれば空ではない", () => {
    expect(isBlank(" a ")).toBe(false);
  });
});
