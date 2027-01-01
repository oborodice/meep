import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { missingIn, npmScriptsIn, scriptsIn } from "../scripts/test/commands.ts";

const files = execFileSync("git", ["ls-files", "*.md"], { encoding: "utf8" }).trim().split("\n");
const read = (path: string) => readFileSync(path, "utf8");

it("文中のコマンドも、コードブロックのコマンドも拾う", () => {
  // スキルを入れたフォルダは、ここでは .agents/skills/
  expect(scriptsIn("run `node <skills>/a/scripts/b.ts`.")).toEqual([
    ".agents/skills/a/scripts/b.ts",
  ]);
  expect(scriptsIn(read("docs/CODE.md"))).toContain("scripts/bundle-size.ts");
  expect(npmScriptsIn(read("docs/CONTRIBUTING.md"))).toContain("db:check");
});

it.each(files)("%s のコマンドが動かすスクリプトは、どれもある", (file) => {
  expect(missingIn(read(file))).toEqual([]);
});
