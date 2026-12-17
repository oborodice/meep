import { describe, expect, it } from "vitest";
import { MAX_CATEGORY_NAME_LENGTH, isValidCategoryName } from "./category";

describe("isValidCategoryName", () => {
  it("文字があり、上限の長さまでなら認める", () => {
    expect(isValidCategoryName("仕事")).toBe(true);
    expect(isValidCategoryName("a".repeat(MAX_CATEGORY_NAME_LENGTH))).toBe(true);
  });

  it("空・空白と改行だけなら認めない", () => {
    expect(isValidCategoryName("")).toBe(false);
    expect(isValidCategoryName(" \n　")).toBe(false);
  });

  it("上限より長ければ認めない", () => {
    expect(isValidCategoryName("a".repeat(MAX_CATEGORY_NAME_LENGTH + 1))).toBe(false);
  });
});
