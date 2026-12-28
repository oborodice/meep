import { describe, expect, it } from "vitest";
import { normalizeCategoryName } from "./category-name";

describe("normalizeCategoryName", () => {
  it("前後の空白・改行を取り除き、中の空白は残す", () => {
    expect(normalizeCategoryName("\n　旅行 の計画 ")).toBe("旅行 の計画");
  });
});
