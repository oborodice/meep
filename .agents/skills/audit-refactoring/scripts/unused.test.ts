import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { printedUnder } from "../../audit/scripts/test/printed.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main } from "./unused.ts";

function run(code: Record<string, string>): number {
  const { shell, readFile } = repository(code);
  return main([], shell, readFile);
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("クラスとオブジェクトのメソッドのうち、ほかのファイルが使わない名前を出す。private と、値だけのものは出さない", () => {
  run({
    "src/a.ts": [
      "export class A {",
      "  constructor() {}",
      "  #hidden = 1; private kept() {}",
      "  used() {}",
      "  own() { this.own(); }",
      "}",
      "export const store = { get used2() { return 1; }, left() {}, size: 1 };",
    ].join("\n"),
    "src/b.ts": "a.used();\nconst { used2 } = b;",
  });
  expect(printedUnder("Members")).toEqual([
    "src/a.ts:5 A.own: used by its own file",
    "src/a.ts:7 store.left: used by nothing",
  ]);
});

it("CommonJS で外に出すものは、追っていないと言う", () => {
  expect(run({ "a.js": "module.exports = { a };" })).toBe(0);
  expect(console.log).toHaveBeenLastCalledWith(
    "(left out: the exports in CommonJS, and their parameters, of a.js)",
  );
});

it("部品の <script> の export のうち、ほかのファイルが使わない名前を出す", () => {
  run({
    "src/A.svelte": "<script>\n  export function open() {}\n  export function shut() {}\n</script>",
    "src/B.svelte": "<script>\n  let a;\n  a.open();\n</script>",
  });
  expect(printedUnder("Members")).toEqual(["src/A.svelte:3 A.shut: used by nothing"]);
});

describe("引数", () => {
  it("どの呼び出しも渡さない、省ける引数を出す。テストだけが渡すなら、そう書く", () => {
    run({
      "src/a.ts": "export function f(a: string, b?: string, now = 1) {}\nf(x);",
      "src/b.ts": 'import * as a from "./a";\na.f(y);',
      "src/a.test.ts": 'import { f } from "./a";\nf(x, undefined, 5);',
    });
    expect(printedUnder("Parameters")).toEqual([
      "src/a.ts:1 f(b): given in none of 2 places, only in tests",
      "src/a.ts:1 f(now): given in none of 2 places, only in tests",
    ]);
  });

  it("どの呼び出しも同じ値を渡す引数を出す。違う値・式・1か所だけの呼び出しは出さない", () => {
    run({
      "src/a.ts": [
        "export const store = { set(kind, on, id) {} };",
        "const once = (a) => {};",
        "once(1);",
      ].join("\n"),
      "src/b.ts":
        'import { store } from "./a";\nstore.set("x", true, b);\nstore.set("x", false, b);',
    });
    expect(printedUnder("Parameters")).toEqual(['src/a.ts:1 store.set(kind): "x" in all 2 places']);
  });

  it("#shared から、別の名前で受け取った関数の呼び出しも数える", () => {
    run({
      "shared/a.ts": "export function f(a: string, b?: string) {}",
      "src/b.ts": 'import { f as g } from "#shared/a";\ng(x);',
      "package.json": '{ "imports": { "#shared/*": "./shared/*.ts" } }',
    });
    expect(printedUnder("Parameters")).toEqual(["shared/a.ts:1 f(b): given in none of 1 place"]);
  });

  it("フォルダの index.ts を、フォルダの名前で読み込んだ所も数える", () => {
    run({
      "src/a/index.ts": "export function f(a: string, b?: string) {}",
      "src/b.ts": 'import { f } from "./a";\nf(x);',
    });
    expect(printedUnder("Parameters")).toEqual(["src/a/index.ts:1 f(b): given in none of 1 place"]);
  });

  it("クラスを作るときの引数も見る。型と instanceof に使うだけの所は、作る所に数えない", () => {
    run({
      "src/a.ts":
        "export class A {\n  reset() {}\n  constructor(private id: string, kind: string, private size?: number) {}\n}",
      "src/b.ts":
        'import { A } from "./a";\nlet a: A = new A(x, "k");\nnew A(y, "k");\nif (a instanceof A) z();',
    });
    expect(printedUnder("Parameters")).toEqual([
      'src/a.ts:3 A(kind): "k" in all 2 places',
      "src/a.ts:3 A(size): given in none of 2 places",
    ]);
  });

  it("オブジェクトや変数に入れた関数は、どう呼ばれるか分からないため出さない", () => {
    run({
      "src/a.ts": "function a(size?: number) {}\na();\nuse({ onsave: a });",
      "src/b.ts": "function b(size?: number) {}\nb();\nconst c = b;",
    });
    expect(printedUnder("Parameters")).toEqual([]);
  });

  it("継いだクラスがあるクラスは、何を渡すか分からないため出さない", () => {
    run({
      "src/a.ts": "class A {\n  constructor(size?: number) {}\n}\nnew A();\nclass B extends A {}",
    });
    expect(printedUnder("Parameters")).toEqual([]);
  });

  it("関数の中の関数は、同じ名前のものが別の所にもありうるため出さない", () => {
    run({ "src/a.ts": "function outer() {\n  function f(a?: string) {}\n  f();\n}\nouter();" });
    expect(printedUnder("Parameters")).toEqual([]);
  });

  it("import(…) で読むファイルの関数は、何を渡すか分からないため出さない", () => {
    run({
      "src/a.ts": "export function f(a?: string) {}\nf();",
      "src/b.ts": '(await import("./a")).f(1);',
    });
    expect(printedUnder("Parameters")).toEqual([]);
  });

  it("値として渡した関数・並びを広げて渡す呼び出しは、何を渡すか分からないため出さない", () => {
    run({
      "src/a.ts":
        "function f(a?: string) {}\nf();\nlist.map(f);\nfunction g(a?: string, b?: string) {}\ng(...c);",
    });
    expect(printedUnder("Parameters")).toEqual([]);
  });
});

describe("props", () => {
  const PROPS =
    '<script lang="ts">\n  let { a, b = 1, c, children, foot, ...rest }: { a: string; c?: string; children?: Snippet; foot?: Snippet } = $props();\n</script>';
  const user = (markup: string) => `<script>\n  import A from "./A.svelte";\n</script>\n${markup}`;

  it("どこも渡さない省ける props と、どこも同じ値を渡す props を出す", () => {
    run({
      "src/A.svelte": PROPS,
      "src/B.svelte": user('<A a="x">text</A>\n<A a="x">{#snippet foot()}f{/snippet}</A>'),
    });
    expect(printedUnder("Props")).toEqual([
      'src/A.svelte:2 a: "x" in all 2 places',
      "src/A.svelte:2 b: given in none of 2 places",
      "src/A.svelte:2 c: given in none of 2 places",
    ]);
  });

  it("bind: と、式と、値を書かない(true の)props も、渡したとみなす", () => {
    run({
      "src/A.svelte": PROPS,
      "src/B.svelte": user("<A a={x} bind:b={y} c>\n  text\n</A>\n<A a={x} {foot} />"),
    });
    expect(printedUnder("Props")).toEqual([]);
  });

  it("どこも値を書かずに渡す props は、true を渡したとみなす", () => {
    run({
      "src/A.svelte": PROPS,
      "src/B.svelte": user("<A a={x} b={y} c {foot}>t</A>\n<A a={x} b={y} c {foot}>t</A>"),
    });
    expect(printedUnder("Props")).toEqual(["src/A.svelte:2 c: true in all 2 places"]);
  });

  it("文字と式を混ぜた値は、同じ書き方でも、同じ値とはみなさない", () => {
    const place = user('<A a="x{y}" b={y} c={y} {foot}>t</A>');
    run({ "src/A.svelte": PROPS, "src/B.svelte": place, "src/C.svelte": place });
    expect(printedUnder("Props")).toEqual([]);
  });

  it("コメントと空白だけの中身は、children を渡したとみなさない", () => {
    run({
      "src/A.svelte": PROPS,
      "src/B.svelte": user("<A a={x} b={y} c={z} {foot}>\n  <!-- d -->\n</A>"),
    });
    expect(printedUnder("Props")).toEqual(["src/A.svelte:2 children: given in none of 1 place"]);
  });

  it("import(…) で読む所がある部品は、何を渡すか分からないため出さない", () => {
    run({
      "src/A.svelte": PROPS,
      "src/B.svelte": user('<A a="x" />'),
      "src/c.ts": 'import("./A.svelte");',
    });
    expect(printedUnder("Props")).toEqual([]);
  });

  it("{...} で広げて渡す所があれば、何を渡すか分からないため出さない", () => {
    run({ "src/A.svelte": PROPS, "src/B.svelte": user("<A {...x} />") });
    expect(printedUnder("Props")).toEqual([]);
  });
});

it("読めないコードがあれば、理由を出して 1 で終わる", () => {
  expect(run({ "broken.ts": "const = ;" })).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("broken.ts"));
});

it("引数があれば、使い方を出す", () => {
  expect(main(["a.ts"], fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});

it("読めないファイルは、挙げて除き、残りを見る", () => {
  expect(run({ "a.ts": "", "broken.ts": "const = ;" })).toBe(0);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Left out: broken.ts"));
});
