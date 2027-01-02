// スクリプトが外のコマンドを動かす口。テストでは偽物(test/fake-shell.ts)に差し替える
// 同じ役目のものが、スキルの側にもある(中身は、それぞれが使う分だけ): どちらも、相手なしで動くように
import { execFileSync, spawnSync } from "node:child_process";

export interface Attempt {
  succeeded: boolean;
  // 出力とエラーの出力をつなげたもの。コマンドを始められなければ、終わりに Node.js の言うわけが付く
  output: string;
  // シグナルで止められた(Ctrl-C)
  stopped: boolean;
}

export interface Shell {
  // 出力を受け取る(末尾の改行は落とす)。失敗したら投げ、コマンドのエラーの出力はエラーに載る
  read(command: string, args: string[], cwd?: string): string;
  // 出力を画面に出したまま動かし、成功したかを返す
  run(command: string, args: string[]): boolean;
  // 成功したかだけを知る(失敗が答えの1つであるコマンド: ref があるか)。出力は捨てる。
  // 途中で止められたのも失敗に見えるので、Ctrl-C ですぐに終わらないスクリプトは、attempt の stopped も見る
  succeeds(command: string, args: string[]): boolean;
  // 失敗が答えの1つで、出力も読むコマンド(テストを流す)
  attempt(command: string, args: string[], cwd?: string): Attempt;
}

// テストの出力と落ちた job のログは、既定の上限(1 MiB)を超えうる。
// 超えるとコマンドは途中で止められ、落ちたのと見分けられない
const MAX_OUTPUT = 256 * 1024 * 1024;

// 出力を受け取るコマンドに渡す環境変数。使う人が色を付けさせる設定(ここで除く2つ)をしていると、
// gh は、読むのがスクリプトでも JSON に色を付け、JSON として読めなくなる
const envWithoutForcedColor = (): NodeJS.ProcessEnv => ({
  ...process.env,
  CLICOLOR_FORCE: undefined,
  GH_FORCE_TTY: undefined,
});

function read(command: string, args: string[], cwd?: string): string {
  return execFileSync(command, args, {
    cwd,
    env: envWithoutForcedColor(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: MAX_OUTPUT,
  }).trimEnd();
}

function attempt(command: string, args: string[], cwd?: string): Attempt {
  const { status, signal, stdout, stderr, error } = spawnSync(command, args, {
    cwd,
    env: envWithoutForcedColor(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: MAX_OUTPUT,
  });
  // コマンドがないときは、出力が何もないため、Node.js の言葉(spawnSync cf ENOENT)で、どれがないかを伝える
  return {
    succeeded: status === 0,
    output: (stdout ?? "") + (stderr ?? "") + (error === undefined ? "" : `\n${error.message}`),
    stopped: signal !== null,
  };
}

export const realShell: Shell = {
  read,
  run: (command, args) => spawnSync(command, args, { stdio: "inherit" }).status === 0,
  succeeds: (command, args) => attempt(command, args).succeeded,
  attempt,
};

// 失敗したら、その先へ進まずに止める。出力は run のまま画面に出す(途中の問いに、その場で答えられるように)
export function runOrThrow(shell: Shell, command: string, args: string[]): void {
  if (!shell.run(command, args)) throw new Error(`Failed: ${[command, ...args].join(" ")}`);
}
