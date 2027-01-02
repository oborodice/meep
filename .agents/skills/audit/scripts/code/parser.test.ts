import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { inProject } from "../../../working-rules/scripts/project.ts";
import { parseCode } from "./parser.ts";
import { visit } from "./tree.ts";

const typesIn = (path: string, source: string) =>
  [...visit(parseCode(path, source).program)].map(({ node }) => node.type);

describe("parseCode", () => {
  // 右は、その書き方を読んだときだけにある節
  it.each([
    ["a.js", "const a = <p>b</p>;", "JSXElement"],
    ["a.jsx", "const a = <p>b</p>;", "JSXElement"],
    ["a.tsx", "const a = <T,>(b: T) => <p>{b}</p>;", "JSXElement"],
    // JavaScript として読むと、比べる式になる
    ["a.tsx", "f<T>(x);", "CallExpression"],
    ["a.ts", "const a = <b>c;", "TSTypeAssertion"],
    ["a.ts", "enum A { B = 1 }", "TSEnumDeclaration"],
    ["a.ts", "namespace A { export const b = 1; }", "TSModuleDeclaration"],
    ["a.ts", "@a class B { @c() d = 1; }", "Decorator"],
    ["a.js", "@a class B {}", "Decorator"],
    ["a.ts", "const a = b satisfies C;", "TSSatisfiesExpression"],
    ["a.mts", "await a;", "AwaitExpression"],
    ["a.mts", "const a = <b>c;", "TSTypeAssertion"],
    ["a.cts", 'import a = require("b");', "TSImportEqualsDeclaration"],
    ["a.js", 'import a from "./a.json" with { type: "json" };', "ImportAttribute"],
    // JSX も TypeScript も読む形では、型の付いた呼び出しになる
    ["a.js", "a < b > (c);", "BinaryExpression"],
    ["a.js", "var a; let a; a < b > (c);", "BinaryExpression"],
    // CommonJS だけで書けるもの
    ["a.js", "if (a) return;", "ReturnStatement"],
    ["a.cjs", "with (a) { b; }", "WithStatement"],
  ])("%s の %s を読む(%s)", (path, source, type) => {
    expect(typesIn(path, source)).toContain(type);
  });

  it("using は、宣言として読む", () => {
    const { program } = parseCode("a.ts", "{ using a = b(); }");
    expect([...visit(program)].map(({ node }) => node)).toContainEqual(
      expect.objectContaining({ type: "VariableDeclaration", kind: "using" }),
    );
  });

  // 型の確かめが見つけるもので、木にするのは止めない
  it.each([
    ["a.ts", "let a; let a;"],
    ["a.tsx", "let a; let a;"],
    ["a.ts", "export { a };"],
  ])("%s で、読めるが、動かすと誤りになる %s も読む", (path, source) => {
    expect(() => parseCode(path, source)).not.toThrow();
  });

  it("#! の行は、コメントに入れない", () => {
    const { comments } = parseCode("a.ts", "#!/usr/bin/env node\n// a\nb;");
    expect(comments).toEqual([{ type: "Comment", start: 20, end: 24 }]);
  });

  it("読めなければ、初めの読み方(モジュール)の誤りを投げる", () => {
    expect(() => parseCode("a.js", "await a; b c;")).toThrow("Unexpected token (1:11)");
  });
});

// 動かしたプロジェクトの node_modules を作り、そこで読み込んだ parser.ts を返す。
// real はここにあるものの写しで、ほかは、書いた中身のファイル
async function parserWith(real: string[], files: Record<string, string> = {}) {
  const top = mkdtempSync(join(tmpdir(), "parser-"));
  onTestFinished(() => rmSync(top, { recursive: true, force: true }));
  const modules = join(top, "node_modules");
  for (const name of real)
    cpSync(inProject(`node_modules/${name}`), join(modules, name), { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(modules, path)), { recursive: true });
    writeFileSync(join(modules, path), text);
  }
  vi.spyOn(process, "cwd").mockReturnValue(top);
  // 読み込んだものを覚えているため、新しく読み込む
  vi.resetModules();
  return import("./parser.ts");
}

describe("プロジェクトのパッケージ", () => {
  const TYPESCRIPT = "@sveltejs/acorn-typescript";
  const BOTH = ["acorn", TYPESCRIPT];
  const INSTALL =
    "Once the project's owner agrees, this adds it: npm install -D acorn @sveltejs/acorn-typescript";

  it.each<[string, string[], Record<string, string>, string]>([
    ["どちらもなければ", [], {}, `(acorn is missing, ${TYPESCRIPT} is missing)`],
    ["拡張だけがなければ", ["acorn"], {}, `(${TYPESCRIPT} is missing)`],
    [
      "acorn が古ければ",
      BOTH,
      { "acorn/package.json": '{ "version": "8.9.0", "main": "dist/acorn.js" }' },
      "(acorn 8.9.0 is older than 8.16.0)",
    ],
    [
      "拡張が古ければ",
      BOTH,
      { [`${TYPESCRIPT}/package.json`]: '{ "version": "1.0.9", "main": "index.js" }' },
      `(${TYPESCRIPT} 1.0.9 is older than 1.0.11)`,
    ],
    [
      "読み込めなければ",
      BOTH,
      { [`${TYPESCRIPT}/index.js`]: 'throw new Error("cut off");' },
      `(the project's package ${TYPESCRIPT} can't be loaded: cut off)`,
    ],
  ])("%s、その名前と、入れるコマンドを言って投げる", async (_, real, files, problem) => {
    const { needParser } = await parserWith(real, files);
    expect(needParser).toThrow(
      `the project lacks what reads its JavaScript and TypeScript ${problem}. ${INSTALL}`,
    );
  });

  it("一番古い版は、使う", async () => {
    const { needParser } = await parserWith(BOTH, {
      "acorn/package.json": '{ "version": "8.16.0", "main": "dist/acorn.js" }',
      [`${TYPESCRIPT}/package.json`]:
        '{ "version": "1.0.11", "type": "module", "main": "index.js" }',
    });
    expect(needParser).not.toThrow();
  });

  // 拡張の import "acorn" が見つけるのは、拡張の中のもの。それを使っていたら、何も読めない
  it("2つの版の acorn があっても、拡張は、プロジェクトのものを使う", async () => {
    const other = `${TYPESCRIPT}/node_modules/acorn`;
    const own = await parserWith(BOTH, {
      [`${other}/package.json`]: '{ "version": "8.9.0", "main": "index.js" }',
      [`${other}/index.js`]: "module.exports = {};",
    });
    expect(own.parseCode("a.ts", "let a: string;").program.type).toBe("Program");
  });
});
