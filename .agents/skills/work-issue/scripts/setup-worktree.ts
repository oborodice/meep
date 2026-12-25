// 新しい作業は origin の main(--base を渡せば、マージを待つ別の PR のブランチ)から作り、続きの作業は origin のブランチを取り出す。
// ほかの作業の worktree・ブランチを取り違えたり、ほかのエージェントが使っている worktree に入ったりしないよう、合わないときは止まる。
// 使っている間は worktree に印を付け(git worktree lock)、publish.ts が CI の通った後に外す
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { MAIN } from "./base.ts";
import {
  addLockedWorktree,
  copyPackages,
  mainCheckout,
  worktreePath,
} from "../../../../scripts/worktree.ts";

const USAGE = [
  "usage: node .claude/skills/work-issue/scripts/setup-worktree.ts --new <branch> [--base <branch>]",
  "       node .claude/skills/work-issue/scripts/setup-worktree.ts <branch>",
].join("\n");
const LOCK_REASON = "work-issue";

export interface Work {
  branch: string;
  // 新しい作業 (--new) か、続きの作業か
  isNew: boolean;
  // 新しい作業を作り始める、origin のブランチ
  base: string;
}

export interface Worktree {
  path: string;
  // 前の作業が残した worktree を使い直したか
  reused: boolean;
}

export function setupWorktree(
  shell: Shell,
  exists: (path: string) => boolean,
  { branch, isNew, base }: Work,
): Worktree {
  if (branch.includes("/")) throw new Error(`branch name without '/': ${branch}`);

  const top = mainCheckout(shell);
  const path = worktreePath(top, branch);
  const git = (...args: string[]) => shell.read("git", ["-C", top, ...args]);
  const gitSucceeds = (...args: string[]) => shell.succeeds("git", ["-C", top, ...args]);
  git("fetch", "-q", "origin");
  const onOrigin = gitSucceeds("rev-parse", "-q", "--verify", `refs/remotes/origin/${branch}`);
  if (
    isNew &&
    (exists(path) || onOrigin || gitSucceeds("show-ref", "-q", "--verify", `refs/heads/${branch}`))
  ) {
    throw new Error(`${branch} is already taken (worktree or branch); pick another name`);
  }
  if (!isNew && !onOrigin) {
    throw new Error(`origin/${branch} doesn't exist; for new work, pass --new`);
  }

  // 前の作業が残した worktree は、印がなく、変更が残っていないときだけ使い直し、origin の中身に合わせる
  // (origin のブランチは、main に載せ直すと変わる)。先に印を付けるのは、2つのエージェントが同時に来ても、片方だけが通るようにするため
  if (exists(path)) {
    if (!gitSucceeds("worktree", "lock", "--reason", LOCK_REASON, path)) {
      throw new Error(
        `${path} is locked: another agent is using it. If none is, run: git worktree unlock ${path}`,
      );
    }
    try {
      if (shell.read("git", ["-C", path, "status", "--porcelain"])) {
        throw new Error(`${path} has uncommitted changes; another agent may be using it`);
      }
      // 前の中身は、git reflog に残る
      shell.read("git", ["-C", path, "checkout", "-q", "-B", branch, `origin/${branch}`]);
    } catch (error) {
      git("worktree", "unlock", path);
      throw error;
    }
    return { path, reused: true };
  }

  // 作り始めのブランチを upstream に残す(--track)。PR を開くまで、base はここから知る(base.ts)
  const start = isNew
    ? ["--track", "-b", branch, `origin/${base}`]
    : ["-B", branch, `origin/${branch}`];
  addLockedWorktree(shell, top, path, LOCK_REASON, start);
  try {
    copyPackages(shell, top, path);
  } catch (error) {
    // 残すと、同じ名前で作り直せず、続きの作業は node_modules のないまま使い直す。
    // --force 1つでは変更の残ったものまで、2つで印の付いたものも消える
    git("worktree", "remove", "--force", "--force", path);
    if (isNew) git("branch", "-D", branch);
    throw error;
  }
  return { path, reused: false };
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell, exists: (path: string) => boolean): number {
  const read = readArgs(
    { new: { type: "boolean" }, base: { type: "string" } },
    ({ values, positionals }) =>
      positionals.length === 1 && (values.new === true || values.base === undefined),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { values, positionals } = read;
  try {
    const { path, reused } = setupWorktree(shell, exists, {
      branch: positionals[0]!,
      isNew: values.new === true,
      base: values.base ?? MAIN,
    });
    if (reused) console.error(`reusing the existing worktree, at origin/${basename(path)}`);
    console.log(path);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、動いているコマンドが止まった後に、作りかけを片付けてから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell, existsSync);
}
