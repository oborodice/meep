// 同じ役目のものが、スキルの側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import type { Shell } from "../shell.ts";

// 失敗するコマンド(fails: 1つが1回の失敗)と、出力(outputs: コマンドの行の初めの部分から。
// 配列なら、呼ばれた回ごとに順に)を決めておく偽のシェル。
// 動かしたコマンドを順に覚える(別の場所で動かしたものは、前に (場所) を付ける)
export function fakeShell(
  fails: string[],
  outputs: Record<string, string | string[]> = {},
): Shell & { ran: string[] } {
  const ran: string[] = [];
  const left = [...fails];
  const answers = Object.entries(outputs).map(([start, output]) => ({
    start,
    output: Array.isArray(output) ? [...output] : output,
  }));
  // 動かしたことを覚え、失敗するかと出力を返す
  const call = (command: string, args: string[], cwd?: string) => {
    const text = [command, ...args].join(" ");
    ran.push(cwd ? `(${cwd}) ${text}` : text);
    const failing = left.indexOf(text);
    if (failing !== -1) left.splice(failing, 1);
    const answer = answers.find(({ start }) => text.startsWith(start))?.output ?? "";
    const output = Array.isArray(answer) ? (answer.shift() ?? "") : answer;
    return { text, succeeded: failing === -1, output };
  };
  return {
    ran,
    read: (command, args, cwd) => {
      const { text, succeeded, output } = call(command, args, cwd);
      if (!succeeded) throw new Error(`failed: ${text}`);
      return output;
    },
    run: (command, args) => call(command, args).succeeded,
    succeeds: (command, args) => call(command, args).succeeded,
    attempt: (command, args, cwd) => {
      const { succeeded, output } = call(command, args, cwd);
      return { succeeded, output, stopped: false };
    },
  };
}
