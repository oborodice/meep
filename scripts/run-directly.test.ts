import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

// 引数がなくても本当に動いてしまうスクリプト(デプロイ・まとめ直し・ビルド・PR の確かめ・アイコンの作り直し)は動かさない
const skipped = new Set([
  "deploy.ts",
  "squash.ts",
  "bundle-size.ts",
  "pr-conflicts.ts",
  "icons.ts",
]);

// スクリプトとして動くのは入口(import.meta.main)を持つファイルだけで、部品はここで外れる
const isScript = (path: string) => readFileSync(path, "utf8").includes("if (import.meta.main)");

// skill のスクリプトは、skill に書いてある道のり(シンボリックリンクの .claude/skills/)を通す
const scripts = ["scripts", ".claude/skills/work-issue/scripts"].flatMap((dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !skipped.has(name))
    .map((name) => `${dir}/${name}`)
    .filter((script) => isScript(`${root}${script}`)),
);

describe("スクリプトを直接動かす", () => {
  it("どちらのフォルダのスクリプトも拾う", () => {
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
