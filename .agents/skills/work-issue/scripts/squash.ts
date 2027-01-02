// ブランチを最新の base の上に載せ直しながら、fixup のコミット(git commit --fixup <commit>)を、
// それぞれの元のコミットにまとめ、渡されたコマンド(型・lint・書式)で確かめる
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { baseBranch } from "./base.ts";
import { CHECK_ARGS, CHECK_OPTIONS, CHECK_USAGE, saysChecks, passesChecks } from "./checks.ts";
import { rebaseOntoBase } from "./rebase.ts";

const USAGE = `usage: node <skills>/work-issue/scripts/squash.ts ${CHECK_ARGS}
${CHECK_USAGE}`;

// まとめて確かめが全部通れば true。最初に落ちた確かめで止める
export function squash(shell: Shell, checks: string[]): boolean {
  // rebase は、コミットしていない変更があると始まらない。退避(stash)は、ほかの worktree と共有のため使わない
  if (shell.read("git", ["status", "--porcelain"])) {
    throw new Error("commit or discard the remaining changes first");
  }
  const base = baseBranch(shell);
  // 並びを開くエディタの代わりに、何もしないコマンド(:)を渡し、autosquash の並びのまま進める
  rebaseOntoBase(shell, base, [
    "-c",
    "sequence.editor=:",
    "rebase",
    "-q",
    // 2.44 より前の git は、-i がないと、--autosquash を黙って無視する
    "-i",
    "--autosquash",
    // -i だけだと、base にもう入っていて空になるコミットで止まる
    "--empty=drop",
  ]);
  shell.run("git", ["log", "--oneline", `origin/${base}..`]);
  return passesChecks(shell, checks);
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs(
    CHECK_OPTIONS,
    ({ values, positionals }) => positionals.length === 0 && saysChecks(values),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  try {
    return squash(shell, read.values.check ?? []) ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
