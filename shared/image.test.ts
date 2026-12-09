import { describe, expect, it } from "vitest";
import { isImageType } from "./image";

describe("isImageType", () => {
  it("受け付ける形式(WebP)なら true", () => {
    expect(isImageType("image/webp")).toBe(true);
  });

  it("ほかの形式・空・なしなら false", () => {
    expect(isImageType("image/png")).toBe(false);
    expect(isImageType("image/jpeg")).toBe(false);
    expect(isImageType("")).toBe(false);
    expect(isImageType(undefined)).toBe(false);
  });
});
