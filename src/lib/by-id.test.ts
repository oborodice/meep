import { describe, expect, it } from "vitest";
import { putById, removeById } from "./by-id";

const item = (id: string, value = id) => ({ id, value });

describe("putById", () => {
  it("同じ ID があれば、その場所で置き換える", () => {
    const list = [item("a"), item("b"), item("c")];
    putById(list, item("b", "new"));
    expect(list).toEqual([item("a"), item("b", "new"), item("c")]);
  });

  it("なければ、終わりに足す", () => {
    const list = [item("a")];
    putById(list, item("b"));
    expect(list).toEqual([item("a"), item("b")]);
  });
});

describe("removeById", () => {
  it("その ID を除き、ほかの並びは変えない", () => {
    const list = [item("a"), item("b"), item("c")];
    removeById(list, "b");
    expect(list).toEqual([item("a"), item("c")]);
  });

  it("なければ何もしない", () => {
    const list = [item("a")];
    removeById(list, "x");
    expect(list).toEqual([item("a")]);
  });
});
