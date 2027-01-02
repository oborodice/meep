import { expect, it } from "vitest";
import { ownTests, testsFor } from "./tests-of.ts";

it.each([
  ["src/a.ts", ["src/a.test.ts", "src/a.browser.test.ts"]],
  ["src/list.svelte.ts", ["src/list.integration.test.ts"]],
  ["src/Card.svelte", ["src/Card.load.browser.test.ts"]],
  ["src/b.ts", []],
  ["a.config.ts", ["tests/a.config.test.ts"]],
  ["lib/d.js", ["lib/__tests__/d.spec.js", "test/lib/d.test.js", "tests/d.test.js"]],
])("%s のテストは、隣か、テストのフォルダの同じ所にある、同じ名前のもの", (source, expected) => {
  const files = [
    "src/a.ts",
    "src/a.test.ts",
    "src/a.browser.test.ts",
    "src/ab.test.ts",
    "src/list.svelte.ts",
    "src/list.integration.test.ts",
    "src/Card.svelte",
    "src/Card.load.browser.test.ts",
    "src/a.b/c.test.ts",
    "lib/src/b.test.ts",
    "a.config.ts",
    "tests/a.config.test.ts",
    "lib/d.js",
    "lib/__tests__/d.spec.js",
    "test/lib/d.test.js",
    "tests/d.test.js",
    "tests/other/d.test.js",
  ];
  expect(ownTests(source, files)).toEqual(expected);
});

const FILES: Record<string, string> = {
  "src/a.ts": "",
  "src/a.test.ts": "",
  "src/b.test.ts": 'import { a } from "./a";\nimport { c } from "./c";',
  "src/c.ts": "",
  "src/d.test.ts": 'const { c } = await import("./c.ts");',
  "src/e.test.ts": 'vi.mock("./c");',
  "src/f.ts": 'import { c } from "./c";',
  "shared/g.ts": "",
  "src/g.test.ts": 'import "#shared/g";',
  "package.json": '{ "imports": { "#shared/*": "./shared/*.ts" } }',
};

it.each([
  ["自分のテストがあれば、それだけ", "src/a.ts", ["src/a.test.ts"]],
  ["なければ、import しているテスト", "src/c.ts", ["src/b.test.ts", "src/d.test.ts"]],
  ["別の名前(#shared/)での import も", "shared/g.ts", ["src/g.test.ts"]],
])("流すテストは、%s", (_, source, expected) => {
  expect(testsFor(source, Object.keys(FILES), (path) => FILES[path] ?? "")).toEqual(expected);
});
