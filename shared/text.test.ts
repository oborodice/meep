import { describe, expect, it } from "vitest";
import { isBlank, isOverLimit } from "./text";

describe("isBlank", () => {
  it("空白・改行だけなら空とみなす", () => {
    expect(isBlank("")).toBe(true);
    expect(isBlank(" \n\t　")).toBe(true);
  });

  it("文字が1つでもあれば空ではない", () => {
    expect(isBlank(" a ")).toBe(false);
  });
});

describe("isOverLimit", () => {
  it("上限ちょうどまでは超えず、1文字でも多ければ超える", () => {
    expect(isOverLimit("a".repeat(10), 10)).toBe(false);
    expect(isOverLimit("a".repeat(11), 10)).toBe(true);
  });

  it("文字数は JS の length で数える(絵文字は2文字)", () => {
    expect(isOverLimit("😀".repeat(5), 10)).toBe(false);
    expect(isOverLimit(`${"😀".repeat(5)}a`, 10)).toBe(true);
  });
});
