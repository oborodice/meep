import { expect, it } from "vitest";
import { tokensOf } from "./tokens.ts";

const texts = (source: string, path = "a.ts") => tokensOf({ path, source }).map(({ text }) => text);

it("語と記号に分け、元の場所を付ける", () => {
  expect(tokensOf({ path: "a.ts", source: "a1 = 'b c'" })).toEqual([
    { text: "a1", start: 0, end: 2 },
    { text: "=", start: 3, end: 4 },
    { text: "'b c'", start: 5, end: 10 },
  ]);
});

it.each([
  ["コメントに見えるものがある文字列", '"https://a"'],
  ["逃がした引用符がある文字列", String.raw`'it\'s'`],
  ["何行にもわたるテンプレート", "`/* ${b}\n*/`"],
  ["テンプレートの中のテンプレート", "`'${a('\"', `'${b}'`)}'`"],
  ["引用符のある正規表現", "/[\"'`]/"],
  ["/ で終わって見える正規表現", String.raw`/^[/]\//`],
])("%sは1語で、続くコードをそのまま読む", (_, whole) => {
  const rest = [",", "a", "/", "b", ")", ";"];
  expect(texts(`f(${whole}, a / b); // 'c`)).toEqual(["f", "(", whole, ...rest]);
});

it("テンプレートの形の型も1語にする", () => {
  expect(texts("type A = `'${B}`;")).toEqual(["type", "A", "=", "`'${B}`", ";"]);
});

it("コメントを除く", () => {
  expect(texts("a; // b 'c\nd; /* e\nf */")).toEqual(["a", ";", "d", ";"]);
});

it("Svelte は、マークアップも分け、属性の値を1語にする", () => {
  const source = '<!-- a -->\n<p class="b c">don\'t {`d ${`e`}`}</p>';
  expect(texts(source, "A.svelte").join(" ")).toBe(
    '< p class = "b c" > don \' t { `d ${`e`}` } < / p >',
  );
});

it("Svelte の文にある引用符は、次の行の引用符とつなげない", () => {
  expect(texts('<p>5" b\n6" c</p>', "A.svelte").join(" ")).toBe('< p > 5 " b 6 " c < / p >');
});
