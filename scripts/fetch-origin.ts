import type { Shell } from "./shell.ts";

// origin から refs(渡さなければ、全部のブランチ)を取り寄せる。
// 同じ時に別のエージェントも取り寄せていると、先を越されたほうは、ref の値が変わったと言って失敗する。もう1度なら、もう新しい
export function fetchOrigin(shell: Shell, refs: string[] = []): void {
  const fetch = ["fetch", "-q", "origin", ...refs];
  const { succeeded, stopped } = shell.attempt("git", fetch);
  // 途中で止められたら(Ctrl-C)、呼んだスクリプトも、その先へ進ませない
  if (stopped) throw new Error("stopped while fetching from origin");
  if (!succeeded) shell.read("git", fetch);
}
