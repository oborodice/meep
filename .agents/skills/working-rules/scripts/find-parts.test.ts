import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { findParts, pagesFor } from "./find-parts.ts";
import { startIn } from "./test/project.ts";

const GUIDE = "stack-a/parts/criteria/bugs.md";

// files は、top からの道のり。skills は、このスキルを入れたフォルダ
function foundIn(files: string[], skills: string, top = startIn({})): string[] {
  for (const path of [...files, `${skills}/working-rules/SKILL.md`]) {
    mkdirSync(join(top, dirname(path)), { recursive: true });
    writeFileSync(join(top, path), "");
  }
  return findParts(join(top, skills)).map((path) => path.replace(`${top}/`, ""));
}

it.each([
  ["隣のスキル", "home/skills/stack-a", "home/skills"],
  ["スキルのフォルダの隣の stacks/", "repo/stacks/stack-a", "repo/skills"],
  ["プロジェクトの .agents/skills/", ".agents/skills/stack-a", "home/skills"],
  ["プロジェクトの .claude/skills/", ".claude/skills/stack-a", "home/skills"],
  [
    "同じマーケットプレイスのプラグイン",
    "plugins/cache/m/stack-a/1.0.0/stack-a",
    "plugins/cache/m/general/2.0.0",
  ],
  [
    "skills/ を持つプラグイン",
    "plugins/cache/m/stack-a/1.0.0/skills/stack-a",
    "plugins/cache/m/general/2.0.0/skills",
  ],
])("%s にある parts を見つける", (_, folder, skills) => {
  expect(foundIn([`${folder}/parts/review-pr.md`], skills)).toEqual([`${folder}/parts`]);
});

it("足すスキルがなければ、何もない", () => {
  expect(foundIn(["home/skills/audit/SKILL.md"], "home/skills")).toEqual([]);
});

it("外したプラグインと、ほかのマーケットプレイスのものと、紛れたファイルは見ない", () => {
  const files = [
    `plugins/cache/m/stack-a/1.0.0/${GUIDE}`,
    "plugins/cache/m/stack-a/1.0.0/.orphaned_at",
    `plugins/cache/other/stack-a/1.0.0/${GUIDE}`,
    "plugins/cache/m/.DS_Store",
  ];
  expect(foundIn(files, "plugins/cache/m/general/2.0.0")).toEqual([]);
});

it("リンクや写しで、いくつかの所に見えるスキルは、1つだけにする", () => {
  const top = startIn({ [`.agents/skills/${GUIDE}`]: "", [`home/skills/${GUIDE}`]: "" });
  mkdirSync(join(top, ".claude/skills"), { recursive: true });
  symlinkSync("../../.agents/skills/stack-a", join(top, ".claude/skills/stack-a"));
  expect(foundIn([], "home/skills", top)).toEqual(["home/skills/stack-a/parts"]);
  expect(foundIn([], "other/skills", top)).toEqual([".agents/skills/stack-a/parts"]);
  expect(foundIn([], ".agents/skills", top)).toEqual([".agents/skills/stack-a/parts"]);
});

it("スキルのページと一緒に読むものは、そのスキルの名前のページと、フォルダの中のページ", () => {
  const top = startIn({
    "a/audit-bugs.md": "",
    "a/audit-bugs/left-out.md": "",
    "a/audit-bugs/list.json": "",
    "a/review-pr.md": "",
    "b/audit-bugs.md": "",
  });
  const parts = [join(top, "a"), join(top, "b")];
  expect(pagesFor("audit-bugs", parts)).toEqual([
    join(top, "a/audit-bugs.md"),
    join(top, "a/audit-bugs/left-out.md"),
    join(top, "b/audit-bugs.md"),
  ]);
  expect(pagesFor("merge-pr", parts)).toEqual([]);
});

it("リンクからだけ見えるスキルは、リンクの先の場所を返す", () => {
  const top = startIn({ [`else/${GUIDE}`]: "", ".claude/skills/a/SKILL.md": "" });
  symlinkSync("../../else/stack-a", join(top, ".claude/skills/stack-a"));
  expect(foundIn([], "home/skills", top)).toEqual(["else/stack-a/parts"]);
});
