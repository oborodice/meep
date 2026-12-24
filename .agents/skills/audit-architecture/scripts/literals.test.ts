import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../../scripts/args.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main, MIN_NUMBER, MIN_TEXT } from "./literals.ts";

let printed: string[];
beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

function run(files: Record<string, string>): string[] {
  const { shell, readFile } = repository(files);
  expect(main([], shell, readFile)).toBe(0);
  return printed;
}

it("2つのファイルに書いた、同じ文字と数を、ある所を全部並べて出す", () => {
  const files = {
    "a.ts": 'use("x-name");\nuse("x-name", 5_000);',
    "b.ts": "use(`x-name`, 5000);",
  };
  expect(run(files)).toEqual(['"x-name": a.ts:1, a.ts:2, b.ts:1', "5000: a.ts:2, b.ts:1"]);
});

// 記号を含む、長さ length の文字
const textOf = (length: number) => "-".padStart(length, "x");

it("ちょうど一番短い文字と、ちょうど一番小さい数も出す", () => {
  const line = `use("${textOf(MIN_TEXT)}", ${MIN_NUMBER});`;
  expect(run({ "a.ts": line, "b.ts": line })).toEqual([
    `"${textOf(MIN_TEXT)}": a.ts:1, b.ts:1`,
    `${MIN_NUMBER}: a.ts:1, b.ts:1`,
  ]);
});

it.each([
  ["1語だけの文字", 'on("keydown");'],
  ["短い文字", `use("${textOf(MIN_TEXT - 1)}");`],
  ["コマンドの指定", 'run("--json");'],
  ["小さい数", `wait(${MIN_NUMBER - 1});`],
  ["import の道のり", 'import "./x-name";'],
  ["export の道のり", 'export * from "./x-name";'],
  ["型の中の文字", 'type T = "x-name";'],
  ["コメントの中の文字", '// use("x-name")'],
])("%sは出さない", (_, line) => {
  expect(run({ "a.ts": line, "b.ts": line })).toEqual(["(none)"]);
});

it.each([
  ["1つのファイルにだけある", "b.ts", ""],
  ["ほかはテストにだけある", "a.test.ts", 'use("x-name");'],
])("%s文字は出さない", (_, path, other) => {
  expect(run({ "a.ts": 'use("x-name"); use("x-name");', [path]: other })).toEqual(["(none)"]);
});

it("ファイルの一覧を読めなければ、理由を出して 1 で終わる", () => {
  expect(
    main(
      [],
      fakeShell(["git ls-files --cached --others --exclude-standard --deduplicate *.ts *.svelte"]),
    ),
  ).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    "failed: git ls-files --cached --others --exclude-standard --deduplicate *.ts *.svelte",
  );
});

it.each([[["src"]], [["--all"]]])("引数が %j なら、何も読まずに、使い方を出して終わる", (args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
