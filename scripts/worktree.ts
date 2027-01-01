// その間だけの、git の worktree を作る
// 同じ役目のものが、スキルの側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import { rmSync } from "node:fs";
import { join } from "node:path";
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

// エージェントが作業する worktree を入れるフォルダ(vite.config.ts が、見張りから外す)。top は元の checkout。
// スキルが、ここに作る
export const worktreesIn = (top: string): string => join(top, ".claude", "worktrees");

// top の node_modules を path に写す。リンクにすると、Vite が worktree の外のファイル(画像の縮小に使う .wasm)を配らない。
// macOS(APFS)では中身を写さない複製(-c)で一瞬で済み、ほかでは入れ直す
export function copyPackages(shell: Shell, top: string, path: string): void {
  const copy = ["-cR", join(top, "node_modules"), join(path, "node_modules")];
  const { succeeded, stopped } = shell.attempt("cp", copy);
  // 途中で止められたら(Ctrl-C)、写せなかったのと取り違えて、入れ直しを始めない
  if (stopped) throw new Error("stopped while copying node_modules");
  // --silent にすると、npm は失敗の理由も出さない
  if (!succeeded) shell.read("npm", ["ci", "--loglevel=error"], path);
}
