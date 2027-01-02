import { describe, expect, it } from "vitest";
import { changedImageIds, isImageType, mergeImages } from "./image";
import { memoImage } from "./test/memo";
import { MERGES } from "./test/merge-images";

const images = (names: string) => Array.from(names, memoImage);

describe("変えた画像だけの反映(mergeImages)", () => {
  it.each(MERGES)("$name", ({ held, latest, ids, merged }) => {
    expect(mergeImages(images(held), images(latest), [...ids])).toEqual(images(merged));
  });
});

describe("変えた画像(changedImageIds)", () => {
  it("外した画像と付けた画像の ID を返す。並びだけが違えば、変えていない", () => {
    expect(changedImageIds(images("abc"), images("cbx"))).toEqual(["a", "x"]);
    expect(changedImageIds(images("ab"), images("ba"))).toEqual([]);
  });
});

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
