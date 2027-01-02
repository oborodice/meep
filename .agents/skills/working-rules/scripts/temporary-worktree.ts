// その間だけの git の worktree
// 入れた先のプロジェクトに同じものがあっても、スキルだけで動くように、ここにも持つ
import { rmSync } from "node:fs";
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
