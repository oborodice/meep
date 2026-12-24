// squash.ts と publish.ts が、ブランチを origin の base の上に載せ直す部品
import type { Shell } from "../../../../scripts/shell.ts";
import { MAIN } from "./base.ts";

const CHECKS = ["check", "lint", "format:check"];

// このブランチが載っていた base の先頭。base が書き換えられていても、手元の origin/<base> の reflog から見つかる。
// 見つからなければ空
function forkPoint(shell: Shell, onto: string): string {
  const { succeeded, output } = shell.attempt("git", ["merge-base", "--fork-point", onto, "HEAD"]);
  return succeeded ? output.trim() : "";
}

// range の片側だけにあるコミットの題。同じ変更が反対側にもあるものは、載せ直すと消えるので除く
function subjects(shell: Shell, side: "left" | "right", range: string[]): string[] {
  const only = ["--no-merges", "--cherry-pick", `--${side}-only`, "--format=%s"];
  return shell
    .read("git", ["log", ...only, ...range])
    .split("\n")
    .filter(Boolean);
}

// 載せ直すコミットを決める、git rebase の終わりの引数。
// base のコミットの古い版を自分のものとして残したり、自分のコミットを落としたりしうるときは、止める
function upstreamArgs(shell: Shell, base: string): string[] {
  const onto = `origin/${base}`;
  const stop = (reason: string) => {
    throw new Error(
      `can't tell which commits are this branch's own: ${reason}\n` +
        `find the last commit that isn't its own (git log --oneline ${onto}..), ` +
        `run git rebase --onto ${onto} <that commit>, then run this script again`,
    );
  };
  // main は書き換えられないので、探さなくてよい
  const start = base === MAIN ? "" : forkPoint(shell, onto);
  if (base !== MAIN && !start) stop(`no earlier state of ${onto} known here is in it`);

  const gained = new Set(subjects(shell, "right", [`HEAD...${onto}`]));
  const own = subjects(shell, "left", [`HEAD...${onto}`, ...(start ? [`^${start}`] : [])]);
  const copies = own.filter((subject) => gained.has(subject));
  if (copies.length > 0) {
    stop(`${onto} has other commits with the same subjects:\n${copies.join("\n")}`);
  }
  if (!start) return [onto];

  const left = subjects(shell, "left", [`${start}...${onto}`]);
  const gone = left.filter((subject) => !gained.has(subject));
  if (gone.length > 0) stop(`${onto} no longer has these commits:\n${gone.join("\n")}`);
  return ["--onto", onto, start];
}

// git に args を渡して、自分のコミットだけを origin/<base> の上へ rebase する。
// ぶつかれば、rebase を途中のまま残し、ぶつかったファイルを挙げて止める
export function rebaseOntoBase(shell: Shell, base: string, args: string[]): void {
  const upstream = upstreamArgs(shell, base);
  try {
    shell.read("git", [...args, ...upstream]);
  } catch (error) {
    const conflicts = shell.read("git", ["diff", "--name-only", "--diff-filter=U"]);
    // ぶつかったのでなければ(未コミットの変更など)、git の言葉のまま止める
    if (!conflicts) throw error;
    throw new Error(
      `the rebase onto origin/${base} stopped on conflicts in:\n${conflicts}\n` +
        "resolve them, run git rebase --continue, then run this script again",
    );
  }
}

// rebase はコミットのときのフックを通らないため、型・lint・書式を確かめ直す。
// 全部通れば true。最初に落ちた確かめで止める
export function passesChecks(shell: Shell): boolean {
  return CHECKS.every((script) => shell.run("npm", ["run", "-s", script]));
}
