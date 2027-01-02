// git の worktree を作る。その間だけのもの(withWorktree)と、エージェントが作業する間、印を付けて残すもの
// 入れた先のプロジェクトに同じものがあっても、スキルだけで動くように、ここにも持つ
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Shell } from "./shell.ts";

// top のリポジトリの ref を dir に取り出し、work を動かす。終わったら(work が失敗しても)dir ごと消す
export function withWorktree<T>(
  shell: Shell,
  top: string,
  ref: string,
  dir: string,
  work: () => T,
): T {
  try {
    shell.read("git", ["-C", top, "worktree", "add", "-q", "--detach", dir, ref]);
  } catch (error) {
    // worktree にならなかったフォルダは、worktree remove では消せない
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  try {
    return work();
  } finally {
    shell.read("git", ["-C", top, "worktree", "remove", "--force", dir]);
  }
}

// 元の checkout の場所。worktree の中から呼んでも、同じ場所を返す
export function mainCheckout(shell: Shell): string {
  return dirname(shell.read("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]));
}

// エージェントが作業する worktree を入れるフォルダと、その中の1つの場所。top は元の checkout
const worktreesIn = (top: string): string => join(top, ".claude", "worktrees");
export function worktreePath(top: string, name: string): string {
  return join(worktreesIn(top), name);
}

// ほかのエージェントが入ったり消したりしないよう、初めから印(git worktree lock)を付けて作る。
// start は、何を取り出すか。git worktree add に、path の後に渡す(ブランチや、オプションとコミット)
export function addLockedWorktree(
  shell: Shell,
  top: string,
  path: string,
  reason: string,
  start: string[],
): void {
  const add = ["worktree", "add", "-q", "--lock", "--reason", reason, path, ...start];
  shell.read("git", ["-C", top, ...add]);
  // git が無視していないプロジェクトで、元の checkout の git add に入らないように。そのプロジェクトのファイルは変えない。
  // フォルダがないのは、偽のシェルのときだけ
  const ignore = join(worktreesIn(top), ".gitignore");
  if (existsSync(dirname(ignore)) && !existsSync(ignore)) writeFileSync(ignore, "*\n");
}

// top の node_modules を path に写す。リンクにすると、Vite が worktree の外のファイル(画像の縮小に使う .wasm)を配らない。
// macOS(APFS)では中身を写さない複製(-c)で一瞬で済み、ほかでは入れ直す
// npm のロックファイルのないプロジェクトでは、どう入れるか分からないので、入れない
export function copyPackages(
  shell: Shell,
  top: string,
  path: string,
  exists: (path: string) => boolean = existsSync,
): void {
  const copy = ["-cR", join(top, "node_modules"), join(path, "node_modules")];
  const { succeeded, stopped } = shell.attempt("cp", copy);
  // 途中で止められたら(Ctrl-C)、写せなかったのと取り違えて、入れ直しを始めない
  if (stopped) throw new Error("stopped while copying node_modules");
  if (succeeded) return;
  if (exists(join(path, "package-lock.json"))) {
    // --silent にすると、npm は失敗の理由も出さない
    shell.read("npm", ["ci", "--loglevel=error"], path);
  } else if (exists(join(top, "node_modules"))) {
    console.error(
      `no packages are installed in ${path}: they couldn't be copied, and it has no package-lock.json. Install them as the project does`,
    );
  }
}
