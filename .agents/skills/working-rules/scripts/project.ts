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

// 使うパッケージが、プロジェクトにないか、古いか、読み込めない
export class NoPackage extends Error {}

export const lacksPackage = (name: string) =>
  new NoPackage(`the project lacks the package ${name}, which this script needs`);

// スキルはパッケージを持たないため、動かしたプロジェクトのものを使う。T は、その中身の型
export function fromProject<T>(name: string): T {
  const load = createRequire(inProject("package.json"));
  try {
    load.resolve(name);
  } catch {
    throw lacksPackage(name);
  }
  try {
    return load(name);
  } catch (error) {
    throw new NoPackage(`the project's package ${name} can't be loaded: ${failureText(error)}`);
  }
}
