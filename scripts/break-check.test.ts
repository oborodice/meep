import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { breakCheck, type Break, type TestRun } from "./break-check.ts";

const ORIGINAL = "export const limit = a < b;\n";
const FAILED = [" FAIL  |unit| a.test.ts > 上限を守る", "", " Tests  1 failed | 3 passed (4)"].join(
  "\n",
);

let dir: string;
let file: string;
// < を <= に変える、どのテストにも使える壊し方
let toLessOrEqual: Break;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "break-check-"));
  file = join(dir, "a.ts");
  writeFileSync(file, ORIGINAL);
  toLessOrEqual = { file, search: "<", replace: "<=" };
});
afterEach(() => rmSync(dir, { recursive: true }));

// テストを流す代わりに、流した時のファイルの中身を覚え、決めた結果を返す
function fakeTests(run: TestRun) {
  const seen: string[] = [];
  const runTests = (testFiles: string[]) => {
    seen.push(`${testFiles.join(" ")}: ${readFileSync(file, "utf8")}`);
    return run;
  };
  return { seen, runTests };
}

describe("breakCheck", () => {
  it("壊したコードでテストを流し、落ちれば見つけたとして、落ちたテストを出す", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts", "b.test.ts"])).toEqual({
      caught: true,
      failed: [" FAIL  |unit| a.test.ts > 上限を守る"],
    });
    expect(seen).toEqual(["a.test.ts b.test.ts: export const limit = a <= b;\n"]);
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("壊してもテストが通れば、見つけられなかったとする", () => {
    const { runTests } = fakeTests({ passed: true, output: " Tests  4 passed (4)" });
    expect(breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toEqual({
      caught: false,
    });
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("テストが落ちずに止まれば(読めないファイル)、見つけたとはせず、出力の終わりを添えて止める", () => {
    const output = "Error: Transform failed\n Test Files  1 failed (1)\n      Tests  no tests";
    const { runTests } = fakeTests({ passed: false, output });
    expect(() => breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toThrow(
      /Transform failed[\s\S]*didn't run/,
    );
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it("止まったときの出力が長ければ、終わりだけを添える", () => {
    const lines = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`);
    const { runTests } = fakeTests({ passed: false, output: lines.join("\n") });
    const check = () => breakCheck(runTests, toLessOrEqual, ["a.test.ts"]);
    expect(check).toThrow("line 100");
    expect(check).not.toThrow(/line 1\n/);
  });

  it("テストを流す途中で失敗しても、ファイルを元に戻す", () => {
    const runTests = () => {
      throw new Error("interrupted");
    };
    expect(() => breakCheck(runTests, toLessOrEqual, ["a.test.ts"])).toThrow("interrupted");
    expect(readFileSync(file, "utf8")).toBe(ORIGINAL);
  });

  it.each([
    ["ない", "<="],
    ["何か所もある", "t"],
  ])("探す文字が%sときは、壊さずに止める", (_, search) => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    expect(() => breakCheck(runTests, { file, search, replace: "x" }, ["a.test.ts"])).toThrow(
      "not once",
    );
    expect(seen).toEqual([]);
  });

  it("壊すファイルがなければ、テストを流さずに止める", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    const missing = { ...toLessOrEqual, file: join(dir, "missing.ts") };
    expect(() => breakCheck(runTests, missing, ["a.test.ts"])).toThrow("ENOENT");
    expect(seen).toEqual([]);
    expect(existsSync(missing.file)).toBe(false);
  });

  it("置き換える文字は、そのまま入れる($ を置き換えの記号として読まない)", () => {
    const { seen, runTests } = fakeTests({ passed: false, output: FAILED });
    breakCheck(runTests, { file, search: "<", replace: "$&$&" }, ["a.test.ts"]);
    expect(seen).toEqual(["a.test.ts: export const limit = a $&$& b;\n"]);
  });
});
