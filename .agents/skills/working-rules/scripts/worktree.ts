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

// 新しい worktree に、プロジェクトのコマンドが要るもの(パッケージ等)を用意する、プロジェクトのスクリプト。
// 何をどう入れるかは、プロジェクトの言語と道具で違うため、ここでは決めない
export const PREPARE = ".agents/project/working-rules/prepare-worktree.ts";

// path を、top にある PREPARE で用意する。path にある PREPARE は使わない: レビューする PR が書き換えたものかもしれない
export function prepareWorktree(
  shell: Shell,
  top: string,
  path: string,
  exists: (path: string) => boolean = existsSync,
): void {
  const script = join(top, PREPARE);
  // PATH の node は、新しいフォルダの中では、別の版になりうる
  if (exists(script)) shell.read(process.execPath, [script, top], path);
  else {
    console.error(
      `nothing was installed in ${path}: ${top} has no ${PREPARE}. Install there what the project's commands need, as its documents say`,
    );
  }
}
