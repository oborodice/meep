import { describe, expect, it } from "vitest";
import { encodeWebp } from "./webp";

// 写真に似せた、細かい変化のある画像(単色だと、画質を変えても大きさがほとんど変わらないため)
function noisy(width: number, height: number): ImageData {
  const image = new ImageData(width, height);
  let seed = 1;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = random() * 255;
    image.data[i + 1] = random() * 255;
    image.data[i + 2] = random() * 255;
    image.data[i + 3] = 255;
  }
  return image;
}

describe("encodeWebp", () => {
  it("渡した画質で作る(画質を低くすると、高くしたときより小さい)", async () => {
    const image = noisy(200, 200);
    const low = await encodeWebp(image, 10);
    const high = await encodeWebp(image, 90);
    expect(low.type).toBe("image/webp");
    expect(low.size).toBeLessThan(high.size);
  });
});
