// スクリプトが外のコマンドを動かす口。テストでは偽物(test/fake-shell.ts)に差し替える
// 入れた先のプロジェクトに同じものがあっても、スキルだけで動くように、ここにも持つ
import { execFileSync, spawnSync } from "node:child_process";

export interface Attempt {
  succeeded: boolean;
  // 出力とエラーの出力をつなげたもの
  output: string;
  // シグナルで止められた(Ctrl-C か、timeLimitMs)
  stopped: boolean;
}

// read と attempt の timeLimitMs は、GitHub の答えを待つ上限。過ぎれば止めて、失敗とする。渡さなければ、終わるまで待つ
export interface Shell {
  // 出力を受け取る(末尾の改行は落とす)。失敗したら投げ、コマンドのエラーの出力はエラーに載る(timeLimitMs で止めたときは、そのわけだけ)
  read(command: string, args: string[], cwd?: string, timeLimitMs?: number): string;
  // 出力を画面に出したまま動かし、成功したかを返す
  run(command: string, args: string[], cwd?: string): boolean;
  // 成功したかだけを知る(失敗が答えの1つであるコマンド: ref があるか)。出力は捨てる。
  // 途中で止められたのも失敗に見えるので、Ctrl-C ですぐに終わらないスクリプトは、attempt の stopped も見る
  succeeds(command: string, args: string[]): boolean;
  // 失敗が答えの1つで、出力も読むコマンド(テストを流す)
  attempt(command: string, args: string[], cwd?: string, timeLimitMs?: number): Attempt;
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

// timeLimitMs を過ぎて止めたのなら、そのわけ。Node.js の言葉(spawnSync gh ETIMEDOUT)では、何が起きたのかわからない
const timeoutReason = (error: unknown, command: string, args: string[], timeLimitMs = 0) =>
  error instanceof Error && "code" in error && error.code === "ETIMEDOUT"
    ? `GitHub didn't answer within ${timeLimitMs / 1000} seconds: ${[command, ...args].join(" ")}`
    : undefined;

function read(command: string, args: string[], cwd?: string, timeLimitMs?: number): string {
  try {
    return execFileSync(command, args, {
      cwd,
      env: envWithoutForcedColor(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: MAX_OUTPUT,
      timeout: timeLimitMs,
    }).trimEnd();
  } catch (error) {
    const reason = timeoutReason(error, command, args, timeLimitMs);
    throw reason === undefined ? error : new Error(reason, { cause: error });
  }
}

function attempt(command: string, args: string[], cwd?: string, timeLimitMs?: number): Attempt {
  const { status, signal, stdout, stderr, error } = spawnSync(command, args, {
    cwd,
    env: envWithoutForcedColor(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: MAX_OUTPUT,
    timeout: timeLimitMs,
  });
  // コマンドがないときは、出力が何もないため、Node.js の言葉(spawnSync gh ENOENT)で、どれがないかを伝える
  const reason = timeoutReason(error, command, args, timeLimitMs) ?? error?.message;
  return {
    succeeded: status === 0,
    output: (stdout ?? "") + (stderr ?? "") + (reason === undefined ? "" : `\n${reason}`),
    stopped: signal !== null,
  };
}

export const realShell: Shell = {
  read,
  run: (command, args, cwd) => spawnSync(command, args, { cwd, stdio: "inherit" }).status === 0,
  succeeds: (command, args) => attempt(command, args).succeeded,
  attempt,
};
