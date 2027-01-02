// 動かしたプロジェクトのファイルの場所。スキルの置き場所からは決めない: スキルは、プロジェクトの外にも入る
import { existsSync, readFileSync } from "node:fs";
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

// 使うパッケージが、プロジェクトにないか、読み込めない
export class NoPackage extends Error {}

// 足りないパッケージを入れるコマンドを勧める文。プロジェクトを変えるので、スクリプトは自分では入れない。
// names には、svelte/compiler のような、中の道のりがあってもよい。svelte だけは勧めない: 部品を書くプロジェクトなら、もう入っている
export function howToAdd(...names: string[]): string {
  const packages = names.map((name) => name.split("/", name.startsWith("@") ? 2 : 1).join("/"));
  if (packages.includes("svelte")) return "";
  return `. Once the project's owner agrees, this adds it: npm install -D ${packages.join(" ")}`;
}

const lacksPackage = (name: string) =>
  new NoPackage(`the project lacks the package ${name}, which this script needs${howToAdd(name)}`);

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

// プロジェクトにあるパッケージの版。なければ undefined。
// package.json を exports に載せないパッケージもあるため、読み込むファイルから上へ、版のあるものを探す
export function versionInProject(name: string): string | undefined {
  let folder: string;
  try {
    folder = dirname(createRequire(inProject("package.json")).resolve(name));
  } catch {
    return undefined;
  }
  for (; ; folder = dirname(folder)) {
    const path = join(folder, "package.json");
    const { version } = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
    if (version !== undefined || folder === dirname(folder)) return version;
  }
}
