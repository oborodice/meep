// スクリプトが外のコマンドを動かす口。テストでは偽物(scripts/test/fake-shell.ts)に差し替える
import { execFileSync, spawnSync } from "node:child_process";

export interface Shell {
  // 出力を受け取る(末尾の改行は落とす)。失敗したら投げ、コマンドのエラーの出力はエラーに載る
  read(command: string, args: string[], cwd?: string): string;
  // 出力を画面に出したまま動かし、成功したかを返す
  run(command: string, args: string[]): boolean;
  // 成功したかだけを知る(失敗が答えの1つであるコマンド: ref があるか、印を付けられたか)。出力は捨てる
  succeeds(command: string, args: string[]): boolean;
}

// CI の待ち(gh pr checks --watch)と、落ちた job のログは、既定の上限(1 MiB)を超えうるため
const MAX_OUTPUT = 256 * 1024 * 1024;

function read(command: string, args: string[], cwd?: string): string {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: MAX_OUTPUT,
  }).trimEnd();
}

export const realShell: Shell = {
  read,
  run: (command, args) => spawnSync(command, args, { stdio: "inherit" }).status === 0,
  succeeds: (command, args) => {
    try {
      read(command, args);
      return true;
    } catch {
      return false;
    }
  },
};
