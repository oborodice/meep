import { describe, expect, it } from "vitest";
import { addMissing, findById, indexById, putById, removeById } from "./by-id";

const item = (id: string, value = id) => ({ id, value });

describe("indexById", () => {
  it("その ID の場所を返し、なければ -1", () => {
    const list = [item("a"), item("b")];
    expect(indexById(list, "b")).toBe(1);
    expect(indexById(list, "x")).toBe(-1);
  });
});

describe("findById", () => {
  it("その ID のものを返し、なければ undefined", () => {
    const list = [item("a"), item("b")];
    expect(findById(list, "b")).toBe(list[1]);
    expect(findById(list, "x")).toBeUndefined();
  });
});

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

describe("addMissing", () => {
  it("まだない ID のものだけを終わりに足し、もうあるものは手元のほうを残す", () => {
    const list = [item("a", "手元")];
    addMissing(list, [item("b"), item("a", "読んだ"), item("c")]);
    expect(list).toEqual([item("a", "手元"), item("b"), item("c")]);
  });
});
