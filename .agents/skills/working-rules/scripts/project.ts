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

// package.json の中身(text)に並ぶパッケージの名前
export function packagesIn(text: string): string[] {
  const { dependencies, devDependencies } = JSON.parse(text) as Record<string, object | undefined>;
  return Object.keys({ ...dependencies, ...devDependencies });
}

function isListed(name: string): boolean {
  const path = inProject("package.json");
  return existsSync(path) && packagesIn(readFileSync(path, "utf8")).includes(name);
}

// プロジェクトが選んだ道具(vite 等)のコマンドの場所。道具を選ぶのはプロジェクトなので、なくても、入れるようには勧めない。
// npx では動かさない: プロジェクトにないものを取り寄せ、--no を付けても、npm のキャッシュに残る別の版を動かす
export function commandOf(name: string): string {
  const command = inProject(`node_modules/.bin/${name}`);
  if (existsSync(command)) return command;
  throw new Error(
    isListed(name)
      ? `the project's ${name}, which this script runs, isn't installed here yet: install its packages first (npm ci)`
      : `the project doesn't use ${name}, which this script runs`,
  );
}

// 足りないパッケージを入れるコマンドを勧める文。プロジェクトを変えるので、スクリプトは自分では入れない。
// names には、svelte/compiler のような、中の道のりがあってもよい。package.json に並ぶのにないものは、まだ入れていないだけ。
// svelte だけは、足すようには勧めない: 部品を書くプロジェクトなら、もう並んでいる
export function howToAdd(...names: string[]): string {
  const packages = names.map((name) => name.split("/", name.startsWith("@") ? 2 : 1).join("/"));
  const missing = packages.filter((name) => isListed(name) && versionInProject(name) === undefined);
  if (missing.length > 0)
    return `. package.json lists ${missing.join(" and ")}: install the project's packages first (npm ci)`;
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
