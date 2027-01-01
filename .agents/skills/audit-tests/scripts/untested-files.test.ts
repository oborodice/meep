import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./untested-files.ts";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("自分のテストのないファイルを、長いものから、import しているテストと並べる", () => {
  const files: Record<string, string> = {
    "src/a.ts": "1;\n",
    "src/a.test.ts": 'import "./b";',
    "src/b.ts": "1;\n",
    "src/c.ts": "1;\n2;\n",
  };
  const shell = fakeShell([], { "git ls-files": Object.keys(files).join("\n") });
  expect(main([], shell, (path) => files[path] ?? "")).toBe(0);
  expect(vi.mocked(console.log).mock.calls.flat()).toEqual([
    "2 src/c.ts: no test imports it",
    "1 src/b.ts: src/a.test.ts",
    "2 of 3 files have no test of their own.",
  ]);
});

it("ファイルを並べられなければ、理由を出して 1 で終わる", () => {
  expect(main([], fakeShell([]))).toBe(1);
  expect(console.error).toHaveBeenCalledWith("git lists no JavaScript, TypeScript or Svelte here");
});

it("引数があれば、使い方を出す", () => {
  const shell = fakeShell([]);
  expect(main(["src"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
