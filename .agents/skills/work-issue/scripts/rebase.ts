// squash.ts と publish.ts が、ブランチを origin の base の上に載せ直す部品
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { fetchOrigin } from "../../working-rules/scripts/fetch-origin.ts";
import { forkPoint } from "../../working-rules/scripts/fork-point.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { inProject } from "../../working-rules/scripts/project.ts";
import { type ReadFile, readIfThere } from "../../audit/scripts/code/code-files.ts";

// 型・lint・書式を確かめる、package.json のコマンドの名前
const CHECKS = ["check", "lint", "format:check"];
// 元のコミットにまとめるためのコミット(git commit --fixup 等)の題
const TO_FOLD = /^(fixup|squash|amend)! /;

const lines = (output: string) => output.split("\n").filter(Boolean);

// range の片側だけにあるコミットの題。同じ変更が反対側にもあるものは、載せ直すと消えるので除く
function subjects(shell: Shell, side: "left" | "right", range: string[]): string[] {
  const only = ["--no-merges", "--cherry-pick", `--${side}-only`, "--format=%s"];
  return lines(shell.read("git", ["log", ...only, ...range]));
}

// 載せ直すコミットを決める、git rebase の終わりの引数。
// base のコミットの古い版を自分のものとして残したり、自分のコミットを落としたりしうるときは、止める
function upstreamArgs(shell: Shell, base: string): string[] {
  const onto = `origin/${base}`;
  // --force-rebase: base が元のコミットまで戻されただけだと、ブランチはもうその上にある。
  // 付けないと git は何もせず、次もここで止まる
  const stop = (reason: string) => {
    throw new Error(
      `can't tell which commits are this branch's own: ${reason}\n` +
        `find the last commit that isn't its own (git log --oneline ${onto}.., or ${onto} when all of these are its own), ` +
        `run git rebase --force-rebase --onto ${onto} <that commit>, then run this script again`,
    );
  };
  // 既定のブランチは書き換えられないので、探さなくてよい
  const isDefault = base === defaultBranch(shell);
  const start = isDefault ? "" : forkPoint(shell, onto);
  if (!isDefault && !start) stop(`no earlier state of ${onto} known here is in it`);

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

  const old = lines(shell.read("git", ["log", "--no-merges", "--format=%s", `${onto}..${start}`]));
  if (old.length > 0) {
    console.error(`leaving out ${old.length} old commit(s) of ${onto}: ${old.join("; ")}`);
  }
  return ["--onto", onto, start];
}

// git に args を渡して、自分のコミットだけを、最新の origin/<base> の上へ rebase する。
// ぶつかれば、rebase を途中のまま残し、ぶつかったファイルを挙げて止める。
// まとめられていない fixup が残っていても、挙げて止める(元のコミットがなければ、git は黙って残す)
export function rebaseOntoBase(shell: Shell, base: string, args: string[]): void {
  // refs/ から書く: - で始まる名前のブランチを、git のオプションと読ませない
  fetchOrigin(shell, [`refs/heads/${base}`]);
  const upstream = upstreamArgs(shell, base);
  try {
    shell.read("git", [...args, ...upstream]);
  } catch (error) {
    // 日本語の名前を、git は初めの設定では "\346…" のような番号にする
    const conflicts = shell.read("git", [
      "-c",
      "core.quotePath=false",
      "diff",
      "--name-only",
      "--diff-filter=U",
    ]);
    // ぶつかったのでなければ(未コミットの変更など)、git の言葉のまま止める
    if (!conflicts) throw error;
    throw new Error(
      `the rebase onto origin/${base} stopped on conflicts in:\n${conflicts}\n` +
        "resolve them, run git rebase --continue, then run this script again",
    );
  }
  const unfolded = lines(shell.read("git", ["log", "--format=%s", `origin/${base}..`])).filter(
    (subject) => TO_FOLD.test(subject),
  );
  if (unfolded.length > 0) {
    throw new Error(
      `commits to fold are left on the branch:\n${unfolded.join("\n")}\n` +
        "run squash.ts; when it leaves them, no commit of this branch has the subject they name: " +
        "reword or drop them",
    );
  }
}

// rebase はコミットのときのフックを通らないため、型・lint・書式を確かめ直す。
// 全部通れば true。最初に落ちた確かめで止める。プロジェクトにないものは、ないと言って飛ばす
export function passesChecks(shell: Shell, readFile: ReadFile): boolean {
  const packageJson = readIfThere(readFile, inProject("package.json")) ?? "{}";
  const { scripts = {} }: { scripts?: Record<string, string> } = JSON.parse(packageJson);
  const missing = CHECKS.filter((script) => !(script in scripts));
  if (missing.length > 0) {
    console.error(`not checked, since package.json has no such script: ${missing.join(", ")}`);
  }
  return CHECKS.filter((script) => script in scripts).every((script) =>
    shell.run("npm", ["run", "-s", script]),
  );
}
