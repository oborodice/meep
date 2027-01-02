// ほかのスキルが足すもの(フォルダ parts)を探す。足すスキルの名前は決めない: 入っていれば使い、なければ何もない
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { inProject } from "./project.ts";

// このスキルを入れたフォルダ
const SKILLS = join(import.meta.dirname, "../..");

// フォルダでないもの(置かれていない所、.DS_Store 等)には、何もない
const pathsIn = (folder: string): string[] =>
  statSync(folder, { throwIfNoEntry: false })?.isDirectory()
    ? readdirSync(folder).map((name) => join(folder, name))
    : [];

// Claude Code のプラグインは、<マーケットプレイス>/<プラグイン>/<版>/ に1つずつ入る。同じマーケットプレイスのものの、スキルのあるフォルダ。
// 外したプラグインのファイルは、印(.orphaned_at)を付けて、しばらく残る
function besidePlugins(skills: string): string[] {
  const version = basename(skills) === "skills" ? dirname(skills) : skills;
  if (!/\/plugins\/cache\/[^/]+\/[^/]+\/[^/]+$/.test(version.replaceAll("\\", "/"))) return [];
  return pathsIn(join(version, "../.."))
    .flatMap(pathsIn)
    .filter((folder) => !existsSync(join(folder, ".orphaned_at")))
    .flatMap((folder) => [folder, join(folder, "skills")]);
}

// 名前が skill のスキルのページ(SKILL.md 等)と一緒に読む、parts にあるページ。
// <skill>.md と <skill>/ の中のものは、.agents/project/ のものと同じように並ぶ
export const pagesFor = (skill: string, parts: string[]): string[] =>
  parts.flatMap((folder) =>
    [join(folder, `${skill}.md`), ...pathsIn(join(folder, skill))].filter(
      (path) => path.endsWith(".md") && existsSync(path),
    ),
  );

// 見つけたフォルダ parts の、本当の場所。1つのスキルが、リンクや写しでいくつかの所に見えても、初めの1つだけ
export function findParts(skills = SKILLS): string[] {
  const places = [
    skills,
    join(skills, "../stacks"),
    inProject(".agents/skills"),
    inProject(".claude/skills"),
    ...besidePlugins(skills),
  ];
  const found = new Map<string, string>();
  for (const skill of places.flatMap(pathsIn)) {
    const parts = join(skill, "parts");
    if (existsSync(parts) && !found.has(basename(skill))) {
      found.set(basename(skill), realpathSync(parts));
    }
  }
  return [...found.values()];
}
