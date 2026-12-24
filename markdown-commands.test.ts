import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import packageJson from "./package.json" with { type: "json" };

const files = execFileSync("git", ["ls-files", "*.md"], { encoding: "utf8" }).trim().split("\n");
const read = (path: string) => readFileSync(path, "utf8");

// `node <道のり>.ts` のスクリプト。コマンドはリポジトリの一番上で動かすため、道のりもそこから
const scriptsOf = (markdown: string) =>
  [...markdown.matchAll(/\bnode ([^\s`]+\.ts)\b/g)].map(([, path]) => path ?? "");
// `npm run <名前>`
const npmScriptsOf = (markdown: string) =>
  [...markdown.matchAll(/\bnpm run ([\w:-]+)/g)].map(([, name]) => name ?? "");

it("文中のコマンドも、コードブロックのコマンドも拾う", () => {
  expect(scriptsOf(read(".agents/skills/work-issue/SKILL.md"))).toContain(
    ".claude/skills/work-issue/scripts/publish.ts",
  );
  expect(scriptsOf(read("docs/CODE.md"))).toContain("scripts/bundle-size.ts");
  expect(npmScriptsOf(read("docs/CONTRIBUTING.md"))).toContain("db:check");
});

it.each(files)("%s のコマンドが動かすスクリプトは、どれもある", (file) => {
  const missingFiles = scriptsOf(read(file)).filter((path) => !existsSync(path));
  const missingNames = npmScriptsOf(read(file)).filter((name) => !(name in packageJson.scripts));
  expect([...missingFiles, ...missingNames]).toEqual([]);
});
