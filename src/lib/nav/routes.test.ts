import { describe, expect, it } from "vitest";
import { ALL, TRASH, categoryRoute, isSame, routeOf, pathOf } from "./routes";

describe("pathOf", () => {
  it("全てのメモは /、ゴミ箱は /trash、カテゴリは /category/<ID>", () => {
    expect(pathOf(ALL)).toBe("/");
    expect(pathOf(TRASH)).toBe("/trash");
    expect(pathOf(categoryRoute("abc"))).toBe("/category/abc");
  });

  it("カテゴリの ID は、パスに使えない文字を符号にする(/ も)", () => {
    expect(pathOf(categoryRoute("a b/c"))).toBe("/category/a%20b%2Fc");
  });
});

describe("routeOf", () => {
  it("/ は全てのメモ、/trash はゴミ箱、/category/<ID> はそのカテゴリ", () => {
    expect(routeOf("/")).toEqual(ALL);
    expect(routeOf("/trash")).toEqual(TRASH);
    expect(routeOf("/category/abc")).toEqual(categoryRoute("abc"));
  });

  it("カテゴリの ID の符号を戻す。pathOf で作ったパスは、元の画面に戻る", () => {
    expect(routeOf("/category/a%20b")).toEqual(categoryRoute("a b"));
    const route = categoryRoute("a b/c");
    expect(routeOf(pathOf(route))).toEqual(route);
  });

  it("知らないパスなら null(ID のないカテゴリ・下にさらに続くパス・末尾の / も)", () => {
    expect(routeOf("/x")).toBeNull();
    expect(routeOf("")).toBeNull();
    expect(routeOf("/category/")).toBeNull();
    expect(routeOf("/category/a/b")).toBeNull();
    expect(routeOf("/trash/")).toBeNull();
    expect(routeOf("/trash/x")).toBeNull();
    expect(routeOf("/category")).toBeNull();
  });

  it("カテゴリの ID の符号が壊れていたら、投げずに null(知らないパスと同じ扱い)", () => {
    expect(routeOf("/category/%E0")).toBeNull();
    expect(routeOf("/category/%")).toBeNull();
    expect(routeOf("/categoryabc")).toBeNull();
  });
});

describe("isSame", () => {
  it("同じパスになる画面なら同じ", () => {
    expect(isSame(ALL, { kind: "all" })).toBe(true);
    expect(isSame(categoryRoute("a"), categoryRoute("a"))).toBe(true);
  });

  it("種類か、カテゴリの ID が違えば違う", () => {
    expect(isSame(ALL, TRASH)).toBe(false);
    expect(isSame(categoryRoute("a"), categoryRoute("b"))).toBe(false);
  });
});
