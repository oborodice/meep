import { afterEach, expect, it } from "vitest";
import { viewer } from "./viewer.svelte";

afterEach(() => {
  viewer.close();
});

it("始めは何も出していない", () => {
  expect(viewer.current).toBeNull();
});

it("開くと、画像の並びと始めの画像を持つ。閉じると何も出さない", () => {
  const images = [
    { memoId: "m", id: "a" },
    { memoId: "m", id: "b" },
  ];
  viewer.open(images, 1);
  expect(viewer.current).toEqual({ items: images, start: 1 });
  viewer.close();
  expect(viewer.current).toBeNull();
});

it("並びは開いたときのものを持つ(後で元の並びが変わっても、出している画像は変えない)", () => {
  const images = [
    { memoId: "m", id: "a" },
    { memoId: "m", id: "b" },
  ];
  viewer.open(images, 0);
  images.pop();
  expect(viewer.current?.items).toHaveLength(2);
});
