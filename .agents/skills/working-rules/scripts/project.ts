// 動かしたプロジェクトのファイルの場所。スキルの置き場所からは決めない: スキルは、プロジェクトの外にも入る
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

// 一番上は、.git のあるフォルダ(worktree では、.git はファイル)。git のないところでは、動かしたフォルダ
export function projectRoot(from = process.cwd()): string {
  for (let folder = from; ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (folder === dirname(folder)) return from;
  }
}

// path は、一番上からの道のり
export const inProject = (path: string): string => join(projectRoot(), path);
