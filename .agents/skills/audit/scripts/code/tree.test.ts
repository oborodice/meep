import { describe, expect, it, vi } from "vitest";
import {
  child,
  isFunction,
  literal,
  nameOf,
  readable,
  textOf,
  treeOf,
  visit,
  writtenParts,
  type Node,
} from "./tree.ts";

// TypeScript の1行にある、初めの type の節
function find(source: string, type: string): Node | undefined {
  const { roots } = treeOf({ path: "a.ts", source });
  return roots.flatMap((root) => [...visit(root)]).find(({ node }) => node.type === type)?.node;
}

describe("treeOf", () => {
  const types = ({ roots }: ReturnType<typeof treeOf>) => roots.map(({ type }) => type);

  it("Svelte は、<script module>・<script>・マークアップの順に分け、<script> を instance にする", () => {
    const source = "<p>c</p>\n<script>\nb;\n</script>\n<script module>\na;\n</script>";
    const tree = treeOf({ path: "A.svelte", source });
    expect(types(tree)).toEqual(["Program", "Program", "Fragment"]);
    const [first, second] = tree.roots.map(({ start, end }) => source.slice(start, end).trim());
    expect([first, second]).toEqual(["a;", "b;"]);
    expect(tree.instance).toBe(tree.roots[1]);
  });

  it("<script> のない Svelte は、マークアップだけになる", () => {
    const tree = treeOf({ path: "A.svelte", source: "<p>c</p>" });
    expect(types(tree)).toEqual(["Fragment"]);
    expect(tree.instance).toBeUndefined();
  });

  it.each([
    ["a.ts", "a; // b\nc; /* d\ne */", ["// b", "/* d\ne */"]],
    [
      "A.svelte",
      "<script>\n// a\n</script>\n<!-- b -->\n<p>{/* c */ d}</p>\n<style>\n/* e */\n</style>",
      ["// a", "<!-- b -->", "/* c */", "/* e */"],
    ],
  ])("%s のコメントを、どこにあるものも集める", (path, source, expected) => {
    const { comments } = treeOf({ path, source });
    const inOrder = comments.toSorted((a, b) => a.start - b.start);
    expect(inOrder.map(({ start, end }) => source.slice(start, end))).toEqual(expected);
  });

  it("読めない TypeScript は、途中までの木にせず、ファイルの名前を付けて投げる", () => {
    expect(() => treeOf({ path: "broken.ts", source: "const = ;" })).toThrow(/^broken\.ts: /);
  });
});

it("JSX は、.js にあっても読む", () => {
  expect(() => treeOf({ path: "a.js", source: "const a = <p>b</p>;" })).not.toThrow();
});

describe("readable", () => {
  const good = { path: "a.ts", source: "a;" };
  const broken = { path: "b.ts", source: "const = ;" };

  it("木にできないファイルを、わけと並べて出し、残りを返す", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(readable([good, broken])).toEqual([good]);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^Left out: b\.ts \(b\.ts: /),
    );
  });

  it("1つもできなければ、わけを言って投げる", () => {
    expect(() => readable([broken])).toThrow(/^b\.ts: /);
    expect(readable([])).toEqual([]);
  });
});

it("visit は、節を、囲む節と並べて外側から返す", () => {
  const { roots } = treeOf({ path: "a.ts", source: "f(x);" });
  const visits = roots.flatMap((root) => [...visit(root)]);
  expect(visits.map(({ node, parents }) => [...parents, node].map(({ type }) => type))).toEqual([
    ["Program"],
    ["Program", "ExpressionStatement"],
    ["Program", "ExpressionStatement", "CallExpression"],
    ["Program", "ExpressionStatement", "CallExpression", "Identifier"],
    ["Program", "ExpressionStatement", "CallExpression", "Identifier"],
  ]);
});

it("visit は、型の引数のある呼び出しの中も、書いてある順に返す", () => {
  const { roots } = treeOf({ path: "a.ts", source: "f<A>(b);" });
  const names = roots.flatMap((root) => [...visit(root)]).flatMap(({ node }) => nameOf(node) ?? []);
  expect(names).toEqual(["f", "A", "b"]);
});

it("nameOf は、識別子と、既定値付きの引数の名前を返す", () => {
  expect(nameOf(find("a;", "Identifier"))).toBe("a");
  expect(nameOf(find("function f(b = 1) {}", "AssignmentPattern"))).toBe("b");
  expect(nameOf(find("a.b;", "MemberExpression"))).toBeUndefined();
});

it("writtenParts は、テンプレートの、値の間に書いてある部分を返す", () => {
  const template = find("`a${1}b\\n${2}`;", "TemplateLiteral")!;
  expect(writtenParts(template)).toEqual(["a", "b\n", ""]);
});

it("literal は、書いてあるとおりの値を返す。ほかの式なら undefined", () => {
  expect(literal(find("'1_0';", "Literal"))).toBe("'1_0'");
  expect(literal(find("a;", "Identifier"))).toBeUndefined();
});

it.each([
  ["function f() {}", "FunctionDeclaration", true],
  ["(function () {});", "FunctionExpression", true],
  ["() => {};", "ArrowFunctionExpression", true],
  ["type A = () => void;", "TSFunctionType", false],
])("isFunction(%s) は %s を %s とみなす", (source, type, expected) => {
  const node = find(source, type);
  expect(node && isFunction(node)).toBe(expected);
});

it("child は、ない所には undefined を返す", () => {
  expect(child(find("a;", "Identifier"), "init")).toBeUndefined();
  expect(child(undefined, "init")).toBeUndefined();
});

it.each([
  ['"a\\n"', "Literal", "a\n"],
  ["`a\\n`", "TemplateLiteral", "a\n"],
  ["`a${b}`", "TemplateLiteral", undefined],
  ["12", "Literal", undefined],
])("textOf は、%s の中身を返す。文字列でなければ undefined", (source, type, expected) => {
  expect(textOf(find(`f(${source});`, type))).toBe(expected);
});
