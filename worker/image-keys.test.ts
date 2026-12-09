import { describe, expect, it } from "vitest";
import { IMAGE_PREFIX, imageIdOf, imageKey } from "./image-keys";

const ID = "11111111-1111-4111-8111-111111111111";

describe("imageKey", () => {
  it("画像ごとに images/{ID}/ の下に、大きい画像とサムネイルを分けて置く", () => {
    expect(imageKey(ID, "large")).toBe(`images/${ID}/large`);
    expect(imageKey(ID, "thumb")).toBe(`images/${ID}/thumb`);
  });

  it("どの置き場所も、IMAGE_PREFIX で始まる(掃除はこの下だけを見る)", () => {
    expect(imageKey(ID, "large").startsWith(IMAGE_PREFIX)).toBe(true);
  });
});

describe("imageIdOf", () => {
  it("置き場所から、画像の ID を取り出す(大きい画像・サムネイルとも)", () => {
    expect(imageIdOf(imageKey(ID, "large"))).toBe(ID);
    expect(imageIdOf(imageKey(ID, "thumb"))).toBe(ID);
  });
});
