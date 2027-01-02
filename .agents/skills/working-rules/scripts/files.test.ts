import { expect, it } from "vitest";
import { isCode, isTest, readIfThere } from "./files.ts";

it("ないファイルは undefined にし、あるのに読めなければ投げる", () => {
  const failing = (code: string) => () => {
    throw Object.assign(new Error(code), { code });
  };
  expect(readIfThere(() => "", "a.ts")).toBe("");
  expect(readIfThere(failing("ENOENT"), "a.ts")).toBeUndefined();
  expect(() => readIfThere(failing("EACCES"), "a.ts")).toThrow("EACCES");
});

it.each([
  ["a.ts", true],
  ["a.mjs", true],
  ["a.tsx", true],
  ["A.svelte", true],
  ["a.d.ts", false],
  ["a.json", false],
  ["a.py", false],
])("%s がコードかは %s", (path, expected) => {
  expect(isCode(path)).toBe(expected);
});

it.each([
  ["src/a.spec.mjs", true],
  ["src/a.test.tsx", true],
  ["src/a.test.ts", true],
  ["src/a.browser.test.ts", true],
  ["src/test/gate.ts", true],
  ["test/setup.ts", true],
  ["tests/setup.js", true],
  ["src/__tests__/a.js", true],
  ["src/a.ts", false],
  ["src/latest/a.ts", false],
  ["src/test.ts", false],
])("%s がテストかは %s", (path, expected) => {
  expect(isTest(path)).toBe(expected);
});
