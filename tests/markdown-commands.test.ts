import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { missingIn, npmScriptsIn, scriptsIn } from "../scripts/test/commands.ts";

const files = execFileSync("git", ["ls-files", "*.md"], { encoding: "utf8" }).trim().split("\n");
const read = (path: string) => readFileSync(path, "utf8");

it("文中のコマンドも、コードブロックのコマンドも拾う", () => {
  expect(scriptsIn(read(".agents/skills/work-issue/SKILL.md"))).toContain(
    ".agents/skills/work-issue/scripts/publish.ts",
  );
  expect(scriptsIn(read("docs/CODE.md"))).toContain("scripts/bundle-size.ts");
  expect(npmScriptsIn(read("docs/CONTRIBUTING.md"))).toContain("db:check");
});

it.each(files)("%s のコマンドが動かすスクリプトは、どれもある", (file) => {
  expect(missingIn(read(file))).toEqual([]);
});
