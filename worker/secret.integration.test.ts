import { describe, expect, it } from "vitest";
import { sameSecret } from "./secret";

// 一定時間で比べる仕組み(crypto.subtle.timingSafeEqual)は Workers にしかないため、Workers の中で確かめる

describe("sameSecret", () => {
  it("同じ値なら true", async () => {
    expect(await sameSecret("secret-1", "secret-1")).toBe(true);
  });

  it("違う値なら false(長さが違っても投げない)", async () => {
    expect(await sameSecret("secret-2", "secret-1")).toBe(false);
    expect(await sameSecret("secret", "secret-1")).toBe(false);
    expect(await sameSecret("", "secret-1")).toBe(false);
  });
});
