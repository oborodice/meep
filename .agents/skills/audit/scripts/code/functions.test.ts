import { expect, it } from "vitest";
import { functionsIn } from "./functions.ts";

const measured = (source: string, path = "a.ts") =>
  functionsIn({ path, source }).map(({ lines, place, name }) => `${lines} ${place} ${name}`);

it("関数を、置いた所から取った名前と、コメントと空の行を除いた行の数で返す", () => {
  const source = [
    "function declared() {\n  a;\n  b;\n}",
    "const held = () => {\n  // x\n\n  a;\n};",
    "const o = {\n  method() {\n    a;\n  },\n};",
    "list.map((x) => {\n  a;\n  b;\n});",
  ].join("\n");
  expect(measured(source)).toEqual([
    "4 a.ts:1 declared",
    "3 a.ts:5 held",
    "3 a.ts:11 method",
    "4 a.ts:15 (given to map)",
  ]);
});

it("マークアップの中の関数も返す", () => {
  const button = "<button onclick={() => {\n  a;\n}}>b</button>";
  expect(measured(button, "B.svelte")).toEqual(["3 B.svelte:1 (no name)"]);
});

it("本体を持っていても、クラスと繰り返しは、関数に数えない", () => {
  const source = "class A {\n  b() {}\n}\nfor (const c of d) {\n  e;\n}";
  expect(measured(source)).toEqual(["1 a.ts:2 b"]);
});

it("何に渡したか分からない関数も、渡したものとして返す", () => {
  expect(measured("f()(() => {});")).toEqual(["1 a.ts:1 (given to a call)"]);
});

it("かっこで囲んですぐに呼ぶ関数は、何かに渡した関数とみなさない", () => {
  expect(measured("(function () {})();")).toEqual(["1 a.ts:1 (no name)"]);
});

it("分かれ道・繰り返しの重なりを数える。else if は深くせず、中の関数は、その関数で数える", () => {
  const source = [
    "function deep() { for (const a of b) { if (a) { try { c(); } catch {} } } }",
    "function chain() { if (a) b(); else if (c) d(); else if (e) f(); else if (g) h(); }",
    "function outer() { if (a) { if (b) { c(() => { if (d) e(); }); } } }",
  ].join("\n");
  const depths = functionsIn({ path: "a.ts", source }).map(({ name, depth }) => [name, depth]);
  expect(depths).toEqual([
    ["deep", 3],
    ["chain", 1],
    ["outer", 2],
    ["(given to c)", 1],
  ]);
});
