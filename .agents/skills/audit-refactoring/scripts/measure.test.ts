import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { MAX_FOLDER_FILES } from "../../audit/scripts/code/code-files.ts";
import { printedLines } from "../../audit/scripts/test/printed.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main, SHOWN } from "./measure.ts";

function run(code: Record<string, string>, outputs = {}, fails: string[] = []): number {
  const { shell, readFile } = repository(code, outputs, fails);
  return main([], shell, readFile);
}

// 見出し(初めの部分)の下の行。次の空の行まで
function under(title: string): string[] {
  const lines = printedLines();
  const start = lines.findIndex((line) => line.startsWith(title)) + 1;
  if (start === 0) throw new Error(`"${title}" was not printed`);
  return lines.slice(start, lines.indexOf("", start));
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("ファイルを、変えたコミットの多いものから並べる。テストと、もうないファイルは除く", () => {
  const code = { "once.ts": "", "never.ts": "", "often.ts": "", "a.test.ts": "" };
  run(code, {
    "git log --format= --name-only": "often.ts\ngone.ts\na.test.ts\n\noften.ts\ngone.ts\nonce.ts",
  });
  expect(under("Files changed")).toEqual(["2 often.ts", "1 once.ts", "0 never.ts"]);
});

it("履歴を読めなければ、変えたコミットの数が足りないことと理由を出し、残りは出して、エラーで終わる", () => {
  const history = "git log --format= --name-only";
  expect(run({ "a.ts": "function f() {}" }, {}, [history])).toBe(1);
  expect(console.error).toHaveBeenCalledExactlyOnceWith(
    `Not counted: how often each file changed (failed: ${history})`,
  );
  expect(printedLines().join("\n")).not.toContain("Files changed");
  expect(under("Largest files")).toEqual(["1 a.ts"]);
  expect(under("Longest functions")).toEqual(["1 a.ts:1 f"]);
});

it("ファイルを、コメントと空の行を除いた行の数で、大きいものから並べる。テストは除く", () => {
  const code = {
    "small.ts": "// a\n// b\n\nconst a = 1;\n",
    "large.svelte": "<script>\n  let a = 1;\n</script>\n\n<!-- b -->\n<p>{a}</p>\n",
    "large.test.ts": "a;\nb;\nc;\nd;\ne;",
  };
  expect(run(code)).toBe(0);
  expect(under("Largest files")).toEqual(["4 large.svelte", "1 small.ts"]);
});

it("決まった数を超えるフォルダだけを、ファイルの多いものから並べる", () => {
  const filesIn = (folder: string, count: number) =>
    Array.from({ length: count }, (_, i) => [`${folder}/${i}.ts`, ""]);
  const code = [
    ...filesIn("small", MAX_FOLDER_FILES),
    ...filesIn("large", MAX_FOLDER_FILES + 1),
    ...filesIn("largest", MAX_FOLDER_FILES + 2),
  ];
  run(Object.fromEntries(code));
  expect(under("Folders over")).toEqual([
    `${MAX_FOLDER_FILES + 2} largest`,
    `${MAX_FOLDER_FILES + 1} large`,
  ]);
});

it("長い関数は、大きいものから決まった数だけ出す", () => {
  const code = Array.from(
    { length: SHOWN + 1 },
    (_, i) => `function f${i}() {${"\na;".repeat(i)}\n}`,
  );
  run({ "a.ts": code.join("\n") });
  const names = under("Longest functions").map((line) => line.split(" ").at(-1));
  expect(names).toEqual(Array.from({ length: SHOWN }, (_, i) => `f${SHOWN - i}`));
});

it("長い関数の行には、コメントを除いた行の数・場所・名前を出す", () => {
  run({ "a.ts": "\nfunction f() {\n  // a\n  b;\n}" });
  expect(under("Longest functions")).toEqual(["3 a.ts:2 f"]);
});

it("3つより多い引数と、真偽の引数(型・既定値のどちらでも)を出す", () => {
  run({ "a.ts": "function f(a, b, c, d) {}\nfunction g(a: boolean, b = false, c = 1) {}" });
  expect(under("More than 3 parameters")).toEqual(["4 a.ts:1 f"]);
  expect(under("Boolean parameters")).toEqual(["a.ts:2 g(a)", "a.ts:2 g(b)"]);
});

it("3つ以上重なった分かれ道・繰り返しを出す", () => {
  const nested = (depth: number) => `${"if (a) { ".repeat(depth)}b();${" }".repeat(depth)}`;
  run({ "a.ts": `function deep() { ${nested(3)} }\nfunction shallow() { ${nested(2)} }` });
  expect(under("Branches, loops")).toEqual(["3 a.ts:1 deep"]);
});

it("読めるコードが1つもなければ、どのファイルかを出し、数えるだけの表は出して、エラーで終わる", () => {
  expect(run({ "broken.ts": "const = ;" })).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringMatching(/^Not measured: .*\(broken\.ts: /),
  );
  expect(under("Files changed")).toEqual(["0 broken.ts"]);
  expect(printedLines().join("\n")).not.toContain("Largest files");
});

it("読めないファイルだけを除いて測る", () => {
  expect(run({ "broken.ts": "const = ;", "a.jsx": "<p />;" })).toBe(0);
  expect(under("Largest files")).toEqual(["1 a.jsx"]);
});

it("引数があれば、使い方を出す", () => {
  expect(main(["a.ts"], fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
