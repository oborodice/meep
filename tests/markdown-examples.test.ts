import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";
import { codeFiles, readSource } from "../.agents/skills/audit/scripts/code/code-files.ts";
import { exportsOf, readImports } from "../.agents/skills/audit/scripts/code/imports.ts";
import { realShell } from "../scripts/shell.ts";

const files = execFileSync("git", ["ls-files", "*.md"], { encoding: "utf8" }).trim().split("\n");
const code = codeFiles(realShell);

interface Example {
  // 例を書いて動かすファイル。相対の道のりは、そのフォルダから始まる
  path: string;
  source: string;
}

// TypeScript の例。書く所は、手前で最後に挙げた、試すためのファイル(`audit-….ts`・`worker/audit-….ts`)。
// 挙げていなければ、リポジトリの一番上
const examplesOf = (markdown: string): Example[] =>
  [...markdown.matchAll(/^```ts\n(.*?)^```/gms)].map(({ 1: source = "", index }) => {
    const named = markdown.slice(0, index).matchAll(/`((?:\w+\/)*audit-[^`/\s]+\.ts)`/g);
    return { path: [...named].at(-1)?.[1] ?? "example.ts", source };
  });

// 例が読み込むもののうち、リポジトリにないファイルと、行き先のファイルが外に出していない名前。
// 今の例に出てくる .ts のファイルだけを相手にする(ほかの種類は、あってもないと言う)。Node.js で動かす例の、拡張子の抜けは見つけない。
// ほかのファイルは、行き先を探すためだけに渡す。その中の import は要らないため、空にする
const missingFrom = ({ path, source }: Example): string[] =>
  readImports([path, ...code], (file) => (file === path ? source : "")).flatMap(
    ({ file, names }) => {
      if (file === undefined) return [];
      if (!code.includes(file)) return [file];
      const exported = ["*", ...exportsOf(file, readSource)];
      return names.filter((name) => !exported.includes(name)).map((name) => `${file}: ${name}`);
    },
  );

it("例を、手前で最後に挙げたファイルに書くものとして拾う", () => {
  const markdown = [
    "```ts\na;\n```",
    "`audit-x-try.ts`・`scripts/x.ts`\n```ts\nb;\n```",
    "`src/lib/a/audit-<x>.test.ts`\n```ts\nc;\nd;\n```",
  ];
  expect(examplesOf(markdown.join("\n"))).toEqual([
    { path: "example.ts", source: "a;\n" },
    { path: "audit-x-try.ts", source: "b;\n" },
    { path: "src/lib/a/audit-<x>.test.ts", source: "c;\nd;\n" },
  ]);
});

it("ないファイルと、ファイルにない名前だけを挙げる。パッケージは確かめない", () => {
  const source = `
    import { nothing } from "vitest";
    import { DAY_MS, NOTHING } from "#shared/time";
    import * as gone from "../scripts/gone.ts";
    import worker from "./index";`;
  expect(missingFrom({ path: "worker/audit-x.test.ts", source })).toEqual([
    "shared/time.ts: NOTHING",
    "scripts/gone.ts",
  ]);
});

it.each(files)("%s の例が読み込むものは、どれもある", (file) => {
  expect(examplesOf(readSource(file)).flatMap(missingFrom)).toEqual([]);
});
