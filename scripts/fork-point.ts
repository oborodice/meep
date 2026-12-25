import type { Shell } from "./shell.ts";

// このブランチが分かれたときの、onto(origin/<base>)の先頭。base が後で書き換えられていても、手元の reflog から見つかる。
// 書き換えの後に clone したリポジトリや、reflog の期限が切れたところでは見つからず、空を返す
export function forkPoint(shell: Shell, onto: string): string {
  const { succeeded, output } = shell.attempt("git", ["merge-base", "--fork-point", onto, "HEAD"]);
  return succeeded ? output.trim() : "";
}
