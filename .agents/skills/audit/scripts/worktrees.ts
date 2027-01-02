// 監査のエージェントが1つずつ使う worktree を、どれも同じコミットに作り、終わったら消す。
// レビューのエージェント(review-pr)と、issue の問題がまだ起きるかを見るとき(work-issue)にも使う。
// 誰も何もコミットしないので、ブランチは作らない
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { fetchOrigin } from "../../working-rules/scripts/fetch-origin.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  addLockedWorktree,
  mainCheckout,
  prepareWorktree,
  worktreePath,
} from "../../working-rules/scripts/worktree.ts";

const USAGE = `usage: node <skills>/audit/scripts/worktrees.ts add [--at <commit>] <name>…
       node <skills>/audit/scripts/worktrees.ts remove <path>…
add makes a locked worktree for each name (a-z, 0-9 and -), all at <commit> (default: the latest
default branch of origin), and prints the full commit and what it was taken from, then each path.
remove deletes the worktrees that add made, with whatever is in them. One that is gone is no failure.`;
const LOCK_REASON = "audit";

// 1つ消せなくても、残りは消す。全部消せたかを返す
function removeEach(shell: Shell, paths: string[]): boolean {
  let removed = true;
  for (const path of paths) {
    try {
      // --force 1つでは変更の残ったものまで、2つで印の付いたものも消える
      shell.read("git", ["worktree", "remove", "--force", "--force", path]);
    } catch (error) {
      printFailure(error);
      removed = false;
    }
  }
  return removed;
}

function add(
  shell: Shell,
  names: string[],
  at: string,
  now: Date,
  unique: string,
  exists: (path: string) => boolean,
): void {
  const top = mainCheckout(shell);
  fetchOrigin(shell);
  // 途中で既定のブランチが進んでも、どれも同じコミットになるよう、先に1つに決める
  const commit = shell.read("git", ["rev-parse", "--verify", `${at}^{commit}`]);
  // 前の監査が残した worktree とも、同じ秒に始めたほかのエージェントのものとも重ならないよう、名前に時刻と unique を入れる
  // (20261224-063015-1f9c03ab)
  const time = now.toISOString().slice(0, 19).replaceAll(/[-:]/g, "").replace("T", "-");
  const made: string[] = [];
  try {
    for (const name of names) {
      const path = worktreePath(top, `audit-${name}-${time}-${unique}`);
      addLockedWorktree(shell, top, path, LOCK_REASON, ["--detach", commit]);
      made.push(path);
      prepareWorktree(shell, top, path, exists);
    }
  } catch (error) {
    // 作りかけを使わせないよう、ここで作ったものは全部消す
    removeEach(shell, made);
    throw error;
  }
  console.log([`${commit} (${at})`, ...made].join("\n"));
}

// 名前が audit- で始まるだけの、ほかの作業の worktree を消さないよう、add の付けた印で見分ける
function auditWorktrees(shell: Shell): string[] {
  return shell
    .read("git", ["worktree", "list", "--porcelain"])
    .split("\n\n")
    .map((block) => block.split("\n"))
    .filter((lines) => lines.includes(`locked ${LOCK_REASON}`))
    .map(([first]) => first.slice("worktree ".length));
}

// 渡したものが、どれも残っていないかを返す
function remove(shell: Shell, given: string[], exists: (path: string) => boolean): boolean {
  const paths = given.map((path) => resolve(path));
  const ours = auditWorktrees(shell);
  const unknown = paths.filter((path) => !ours.includes(path));
  const others = unknown.filter(exists);
  const gone = unknown.filter((path) => !exists(path));
  for (const path of others) console.error(`not a worktree that add made: ${path}`);
  for (const path of gone) console.log(`already gone: ${path}`);
  const removed = removeEach(
    shell,
    paths.filter((path) => ours.includes(path)),
  );
  return removed && others.length === 0;
}

// holdSignals は、途中で止められても(Ctrl-C)すぐには終わらないようにする。終わりの番号を返す
export function main(
  args: string[],
  shell: Shell,
  now: Date,
  holdSignals: () => void,
  unique = randomBytes(4).toString("hex"),
  exists = existsSync,
): number {
  const parsed = readArgs(
    { at: { type: "string" } },
    ({ values, positionals: [action, ...rest] }) =>
      rest.length > 0 &&
      (action === "add"
        ? rest.every((name) => /^[a-z0-9-]+$/.test(name))
        : action === "remove" && values.at === undefined),
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [action, ...rest] = parsed.positionals;
  try {
    // 止めたらすぐに終わる。止めた後も、残りの worktree を消し続けないように
    if (action === "remove") return remove(shell, rest, exists) ? 0 : 1;
    // 動いているコマンドが止まった後に、作りかけを片付けてから終わる
    holdSignals();
    add(shell, rest, parsed.values.at ?? `origin/${defaultBranch(shell)}`, now, unique, exists);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2), realShell, new Date(), () => {
    process.on("SIGINT", () => {});
    process.on("SIGTERM", () => {});
  });
}
