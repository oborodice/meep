import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

const JSCPD = join(import.meta.dirname, "../../../../../node_modules/.bin/jscpd");
const SETTINGS = join(import.meta.dirname, "jscpd.json");

// jscpd が並べる行
function rows(files: Record<string, string>): string[] {
  const top = mkdtempSync(join(tmpdir(), "jscpd-"));
  onTestFinished(() => rmSync(top, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(top, path)), { recursive: true });
    writeFileSync(join(top, path), text);
  }
  const { status, stdout } = spawnSync(JSCPD, ["--config", SETTINGS], {
    cwd: top,
    encoding: "utf8",
  });
  expect(status).toBe(0);
  return stdout.split("\n").filter((line) => line.includes(" ~ "));
}

// 名前・文字列・数だけが違う、同じ形
const code = (name: string, limit: number) => `function ${name}(list: string[]) {
  const ${name}s: string[] = [];
  for (const item of list) if (item.length > ${limit}) ${name}s.push(item + "${name}");
  return ${name}s.join("${name}");
}
`;
const markup = (name: string) => `<button class="btn btn-${name}" onclick={() => go("${name}")}>
  <Icon name="${name}" size={16} />
  <span class="text-sm">{${name}}</span>
</button>
`;
const twice = (block: (name: string, limit: number) => string) =>
  `${block("one", 1)}\n${block("two", 2)}`;

it.each([
  ["TypeScript の", "a.ts", twice(code)],
  ["JavaScript の", "a.js", twice(code).replaceAll(": string[]", "")],
  ["部品の <script> の", "A.svelte", `<script lang="ts">\n${twice(code)}</script>\n`],
  ["部品のマークアップの", "A.svelte", twice(markup)],
])("1つのファイルの中で、名前や値だけが違う、%s同じ形を出す", (_, path, text) => {
  expect(rows({ [path]: text })).toEqual([expect.stringMatching(/^\S+ \d+-\d+ ~ \d+-\d+/)]);
});

it("1行だけの、長い同じ形も出す", () => {
  const line = (name: string, limit: number) => `${code(name, limit).replaceAll("\n", "")}\n`;
  expect(rows({ "a.ts": twice(line) })).toEqual([expect.stringMatching(/^a\.ts 1-1 ~ 3-3/)]);
});

it("名前の対応が、場所によって違っても出す", () => {
  const mixed = code("two", 2).replace("return twos", "return others");
  expect(rows({ "a.ts": `${code("one", 1)}\n${mixed}` })).toEqual([
    expect.stringMatching(/^a\.ts 1-5 ~ 7-11/),
  ]);
});

it("2つのファイルにある同じ形を出す", () => {
  expect(rows({ "a.ts": code("one", 1), "b.ts": code("two", 2) })).toEqual([
    expect.stringMatching(/^a\.ts:1-\d ~ b\.ts:1-\d/),
  ]);
});

const names = Array.from({ length: 20 }, (_, i) => `a${i}`);
const imports = (quote: string) =>
  names.map((name) => `import { ${name} } from ${quote}./${name}${quote};\n`).join("");

it.each<[string, Record<string, string>]>([
  ["a.test.ts の", { "a.test.ts": twice(code) }],
  ["a.spec.ts の", { "a.spec.ts": twice(code) }],
  ["test/ の", { "src/test/a.ts": twice(code) }],
  ["tests/ の", { "tests/a.ts": twice(code) }],
  ["__tests__/ の", { "src/__tests__/a.ts": twice(code) }],
  [
    "コードでない CSS の",
    { "a.css": twice((name) => `.${name} {\n${"  color: red;\n".repeat(20)}}\n`) },
  ],
  ["import の並びの", { "a.ts": imports('"'), "b.ts": imports("'") }],
])("%sものは出さない", (_, files) => {
  expect(rows(files)).toEqual([]);
});
