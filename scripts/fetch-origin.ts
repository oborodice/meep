// 同じ役目のものが、スキルの側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import type { Shell } from "./shell.ts";

const FETCH = ["fetch", "-q", "origin"];

// origin の全部のブランチを取り寄せる。
// 同じ時に別のエージェントも取り寄せていると、先を越されたほうは、ref の値が変わったと言って失敗する。もう1度なら、もう新しい
export function fetchOrigin(shell: Shell): void {
  const { succeeded, stopped } = shell.attempt("git", FETCH);
  // 途中で止められたら(Ctrl-C)、呼んだスクリプトも、その先へ進ませない
  if (stopped) throw new Error("stopped while fetching from origin");
  if (!succeeded) shell.read("git", FETCH);
}
