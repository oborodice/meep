import { expect, it } from "vitest";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";
import { codeFiles, isTest } from "./code-files.ts";

const LIST = "git ls-files --cached --others --exclude-standard --deduplicate *.ts *.svelte";

it("コードのファイルに、テストとまだコミットしていないものは入り、型だけのもの(.d.ts)は入らない", () => {
  const shell = fakeShell([], { [LIST]: "src/a.ts\nsrc/a.test.ts\nsrc/b.d.ts\nsrc/C.svelte" });
  expect(codeFiles(shell)).toEqual(["src/a.ts", "src/a.test.ts", "src/C.svelte"]);
});

it("1つもなければ、何もない結果にせず、投げる", () => {
  expect(() => codeFiles(fakeShell([], { [LIST]: "" }))).toThrow("git lists no *.ts or *.svelte");
});

it.each([
  ["src/a.test.ts", true],
  ["src/a.browser.test.ts", true],
  ["src/test/gate.ts", true],
  ["test/setup.ts", true],
  ["src/a.ts", false],
  ["src/latest/a.ts", false],
  ["src/test.ts", false],
])("%s がテストかは %s", (path, expected) => {
  expect(isTest(path)).toBe(expected);
});
