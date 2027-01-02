// 新しい作業は origin の既定のブランチ(--base を渡せば、マージを待つ別の PR のブランチ)から作り、続きの作業は origin のブランチを取り出す
// (フォークから PR を出す人の clone では、フォークのブランチ。fork.ts)。
// ほかの作業の worktree・ブランチを取り違えたり、ほかのエージェントが使っている worktree に入ったりしないよう、合わないときは止まる。
// 新しいブランチには、公開のリポジトリに出してよいかの印も付ける(may-be-public.ts)。
// 使っている間は worktree に印を付け(git worktree lock)、publish.ts が CI の通った後に外す
import { existsSync } from "node:fs";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { fetchOrigin, fetchRemote } from "../../working-rules/scripts/fetch-origin.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { findFork, remoteFor } from "./fork.ts";
import { recordMayBePublic } from "./may-be-public.ts";
import {
  addLockedWorktree,
  copyPackages,
  mainCheckout,
  worktreePath,
} from "../../working-rules/scripts/worktree.ts";

const USAGE = `usage: node <skills>/work-issue/scripts/setup-worktree.ts --new <branch> [--base <branch>] [--private]
       node <skills>/work-issue/scripts/setup-worktree.ts <branch>
--private is for the fix of a severe security flaw: publish.ts then doesn't push the branch.`;
const LOCK_REASON = "work-issue";

interface Work {
  branch: string;
  // 新しい作業 (--new) か、続きの作業か
  isNew: boolean;
  // 新しい作業を作り始める、origin のブランチ
  base: string;
  // 新しい作業が、まだ公開できないもの(重い脆弱性の修正)か
  isPrivate?: boolean;
}

interface Worktree {
  path: string;
  // 前の作業が残した worktree を使い直したか
  reused: boolean;
}

// git の失敗が「ない」「付けられない」という答えであるもの。途中で止められたら(Ctrl-C)、その答えと取り違えない
function gitSucceeds(shell: Shell, top: string, ...args: string[]): boolean {
  const { succeeded, stopped } = shell.attempt("git", ["-C", top, ...args]);
  if (stopped) throw new Error(`stopped during git ${args.join(" ")}`);
  return succeeded;
}

// 前の作業が残した worktree は、印がなく、変更が残っていないときだけ使い直し、start(remote のブランチ)の中身に合わせる
// (remote のブランチは、base に載せ直すと変わる)。別のブランチのもの(a/b と a-b は、同じフォルダになる)と、
// どのブランチにもいないもの(途中の rebase が残っていると、その続きがこのブランチに混ざる)は、使い直さない。
// 先に印を付けるのは、2つのエージェントが同時に来ても、片方だけが通るようにするため
function reuseWorktree(
  shell: Shell,
  top: string,
  path: string,
  branch: string,
  start: string,
): void {
  if (!gitSucceeds(shell, top, "worktree", "lock", "--reason", LOCK_REASON, path)) {
    throw new Error(
      `${path} is locked: another agent is using it. If none is, run: git worktree unlock "${path}"`,
    );
  }
  try {
    if (shell.read("git", ["-C", path, "status", "--porcelain"])) {
      throw new Error(`${path} has uncommitted changes; another agent may be using it`);
    }
    const current = shell.read("git", ["-C", path, "branch", "--show-current"]);
    if (current !== branch) {
      throw new Error(
        `${path} is on ${current || "no branch"}, not on ${branch}. ` +
          `If nobody needs that worktree, run: git worktree remove "${path}"`,
      );
    }
    // 前の中身は、git reflog に残る
    shell.read("git", ["-C", path, "checkout", "-q", "-B", branch, start]);
  } catch (error) {
    shell.read("git", ["-C", top, "worktree", "unlock", path]);
    throw error;
  }
}

function makeWorktree(
  shell: Shell,
  exists: (path: string) => boolean,
  top: string,
  path: string,
  start: string[],
): void {
  addLockedWorktree(shell, top, path, LOCK_REASON, start);
  try {
    copyPackages(shell, top, path, exists);
  } catch (error) {
    // 残すと、同じ名前で作り直せず、続きの作業は node_modules のないまま使い直す。
    // --force 1つでは変更の残ったものまで、2つで印の付いたものも消える
    shell.read("git", ["-C", top, "worktree", "remove", "--force", "--force", path]);
    throw error;
  }
}

// worktree より先に、ブランチだけを作る。同じ名前があれば失敗するので、その先で消すのは、必ずここで作ったもの
function makeWithNewBranch(
  shell: Shell,
  exists: (path: string) => boolean,
  top: string,
  path: string,
  { branch, base, isPrivate = false }: Work,
): void {
  const git = (...args: string[]) => shell.read("git", ["-C", top, ...args]);
  const commit = git("rev-parse", "--verify", `origin/${base}^{commit}`);
  // upstream も一緒に決めさせると、ブランチを作った後に、そちらだけが失敗しうる(ほかの git が設定を書いている間等)
  git("branch", "-q", "--no-track", "--", branch, commit);
  try {
    recordMayBePublic(shell, top, branch, !isPrivate);
    // 作り始めのブランチを upstream に残す。PR を開くまで、base はここから知る(base.ts)
    git("branch", "-q", `--set-upstream-to=origin/${base}`, branch);
    makeWorktree(shell, exists, top, path, [branch]);
  } catch (error) {
    // 残すと、同じ名前で作り直せない。コミットが足されていたら、消さない。
    // 消せなくても投げず、止まったもとの理由を伝える
    const tip = shell.attempt("git", ["-C", top, "rev-parse", `refs/heads/${branch}`]);
    if (tip.output.trim() === commit) shell.succeeds("git", ["-C", top, "branch", "-D", branch]);
    throw error;
  }
}

export function setupWorktree(
  shell: Shell,
  exists: (path: string) => boolean,
  work: Work,
): Worktree {
  const { branch, isNew } = work;
  const top = mainCheckout(shell);
  // ブランチの名前は / を含むことがある。フォルダは、どの作業のものも同じ深さに置く
  const path = worktreePath(top, branch.replaceAll("/", "-"));
  fetchOrigin(shell);
  const remote = remoteFor(findFork(shell));
  if (remote !== "origin") fetchRemote(shell, remote);
  const start = `${remote}/${branch}`;
  const succeeds = (...args: string[]) => gitSucceeds(shell, top, ...args);
  const isPushed = succeeds("rev-parse", "-q", "--verify", `refs/remotes/${start}`);
  if (
    isNew &&
    (exists(path) || isPushed || succeeds("show-ref", "-q", "--verify", `refs/heads/${branch}`))
  ) {
    throw new Error(`${branch} is already taken (worktree or branch); pick another name`);
  }
  if (!isNew && !isPushed) {
    throw new Error(`${start} doesn't exist; for new work, pass --new`);
  }

  if (exists(path)) {
    reuseWorktree(shell, top, path, branch, start);
    return { path, reused: true };
  }
  if (isNew) makeWithNewBranch(shell, exists, top, path, work);
  else makeWorktree(shell, exists, top, path, ["-B", branch, start]);
  return { path, reused: false };
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell, exists: (path: string) => boolean): number {
  const read = readArgs(
    { new: { type: "boolean" }, base: { type: "string" }, private: { type: "boolean" } },
    ({ values, positionals }) =>
      positionals.length === 1 &&
      (values.new === true || (values.base === undefined && !values.private)),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { values, positionals } = read;
  try {
    const [branch] = positionals;
    const { path, reused } = setupWorktree(shell, exists, {
      branch,
      isNew: values.new === true,
      base: values.base ?? defaultBranch(shell),
      isPrivate: values.private,
    });
    if (reused) console.error(`reusing the existing worktree, at the pushed state of ${branch}`);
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
