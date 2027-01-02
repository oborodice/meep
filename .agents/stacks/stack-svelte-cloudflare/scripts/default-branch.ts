import type { Shell } from "./shell.ts";

// 見張るスクリプトは、何度も聞く
const known = new WeakMap<Shell, string>();

// origin の既定のブランチ(main、master 等)。わからなければ main とする
export function defaultBranch(shell: Shell): string {
  const name = known.get(shell) ?? askOrigin(shell) ?? remembered(shell) ?? "main";
  known.set(shell, name);
  return name;
}

// clone が覚えている名前より先に聞く: origin で名前が変わっても、git fetch はそれを直さない
function askOrigin(shell: Shell): string | undefined {
  const args = ["ls-remote", "--symref", "origin", "HEAD"];
  const { output, stopped } = shell.attempt("git", args);
  // 途中で止められたら(Ctrl-C か、答えを待つ上限)、答えがないのと取り違えて、先へ進まない。上限なら、わけは output にある
  if (stopped) {
    throw new Error(`stopped while asking origin for its default branch\n${output}`.trimEnd());
  }
  return /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(output)?.[1];
}

function remembered(shell: Shell): string | undefined {
  const { output } = shell.attempt("git", ["symbolic-ref", "refs/remotes/origin/HEAD"]);
  return /^refs\/remotes\/origin\/(\S+)$/m.exec(output)?.[1];
}
