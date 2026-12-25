import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

// 引数がなくても本当に動いてしまうスクリプト(デプロイ・まとめ直し・ビルドとその確かめ・PR とマイグレーションの確かめ・アイコンの作り直し・監査の準備と調べもの)は動かさない
const skipped = new Set([
  "deploy.ts",
  "squash.ts",
  "unknown-names.ts",
  "repeated-text.ts",
  "external-links.ts",
  "bundle-size.ts",
  "check-build.ts",
  "pr-conflicts.ts",
  "db-check.ts",
  "icons.ts",
  "prepare.ts",
  "action-pins.ts",
  "github-settings.ts",
  "secret-file-names.ts",
  "dependencies.ts",
  "literals.ts",
  "since-releases.ts",
  "measure.ts",
  "repeats.ts",
  "spots.ts",
  "unused.ts",
  "releases.ts",
  "bundled-licenses.ts",
  "ci-history.ts",
  "test-spots.ts",
  "untested-files.ts",
  "server-usage.ts",
  "parts.ts",
]);

// スクリプトとして動くのは入口(import.meta.main)を持つファイルだけで、部品はここで外れる
const isScript = (path: string) => readFileSync(path, "utf8").includes("if (import.meta.main)");

// skill のスクリプトは、skill に書いてある道のり(シンボリックリンクの .claude/skills/)を通す
const skillFolders = readdirSync(new URL("../.claude/skills/", import.meta.url))
  .map((skill) => `.claude/skills/${skill}/scripts`)
  .filter((dir) => existsSync(`${root}${dir}`));
const scripts = ["scripts", ...skillFolders].flatMap((dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !skipped.has(name))
    .map((name) => `${dir}/${name}`)
    .filter((script) => isScript(`${root}${script}`)),
);

describe("スクリプトを直接動かす", () => {
  it("scripts/ のスクリプトも、スキルのスクリプトも拾う", () => {
    expect(scripts).toEqual(
      expect.arrayContaining([
        "scripts/package-facts.ts",
        ".claude/skills/work-issue/scripts/publish.ts",
      ]),
    );
  });

  it.each(scripts)("%s は、直接動かすと動く(引数がなければ、使い方を出して止まる)", (script) => {
    const { status, stderr } = spawnSync("node", [script], { cwd: root, encoding: "utf8" });
    expect(stderr).toContain("usage:");
    expect(status).not.toBe(0);
  });
});
