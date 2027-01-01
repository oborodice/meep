// 動かしたプロジェクトのファイルの場所。スキルの置き場所からは決めない: スキルは、プロジェクトの外にも入る
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { failureText } from "./failure.ts";

// 一番上は、.git のあるフォルダ(worktree では、.git はファイル)。git のないところでは、動かしたフォルダ
export function projectRoot(from = process.cwd()): string {
  for (let folder = from; ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return folder;
    if (folder === dirname(folder)) return from;
  }
}

// path は、一番上からの道のり
export const inProject = (path: string): string => join(projectRoot(), path);

// スキルはパッケージを持たないため、動かしたプロジェクトのものを読み込む。T は、その中身の型
export function packageOfProject<T>(name: string): T {
  try {
    return createRequire(inProject("package.json"))(name);
  } catch (error) {
    // Node.js の言葉の2行目からは、読み込んだ順
    const [reason] = failureText(error).split("\n");
    throw new Error(
      `This script uses the project's package ${name}, which can't be loaded: ${reason}`,
    );
  }
}
