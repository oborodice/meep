import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { printedLines, printedUnder } from "../../audit/scripts/test/printed.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main } from "./texts.ts";

function run(code: Record<string, string>, paths = ["src"]): number {
  const { shell, readFile } = repository(code);
  return main(paths, shell, readFile);
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("コードの文を、行と並べて出す。入る値は {…} にし、コメントと、日本語のない文は出さない", () => {
  const code = {
    "src/a.ts": [
      "// コメント",
      'const a = "保存しました。";',
      'const b = "GET";',
      "const c = `${a}が${b}件あります。`;",
    ].join("\n"),
  };
  expect(run(code)).toBe(0);
  expect(printedUnder("src/a.ts")).toEqual(["2: 保存しました。", "4: {…}が{…}件あります。"]);
});

it("マークアップの文字・属性・<script> の文を出し、改行と続いた空白は1つの空白にする", () => {
  run({
    "src/A.svelte": `<script lang="ts">\nconst a = "題";\n</script>\n<!-- 説明 -->\n<p title="名札">\n  一行目\n  二行目\n</p>`,
  });
  expect(printedUnder("src/A.svelte").toSorted()).toEqual(["2: 題", "5: 一行目 二行目", "5: 名札"]);
});

it("渡したフォルダとファイルだけを見る。テストと、文のないファイルは出さない", () => {
  const code = {
    "src/a.test.ts": '"テスト";',
    "src/d.ts": "1;",
    "src/e.ts": '"文";',
    "srcs/b.ts": '"別";',
    "shared/b.ts": '"渡していない";',
    "shared/c.ts": '"共通";',
  };
  run(code, ["src/", "shared/c.ts"]);
  expect(printedLines()).toEqual(["src/e.ts: 1", "1: 文", "shared/c.ts: 1", "1: 共通"]);
});

it("引数がなければ、使い方を出して止まる", () => {
  expect(main([], fakeShell([]))).toBe(WRONG_ARGS);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage:"));
});

it("渡した所にコードがなければ、失敗で終わる", () => {
  expect(run({ "src/a.ts": '"文";' }, ["srv"])).toBe(1);
});
