// 監査で動かすアプリを用意する。手元のデータの形をそろえ、画面用の API を呼べるように、名前を付けてビルドする
import { readArgs, showUsage } from "../../../working-rules/scripts/args.ts";
import { printFailure } from "../../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import { BUILD_ID_ENV } from "../../../../../vite/build-id.ts";

// ふだんのビルドに付ける名前。画面用の API は、同じ名前を送らないと断る(shared/build.ts)
export const BUILD = "a";
// 手元の D1・R2 の置き場所
const DATA = ".cloudflare/state";

const USAGE = `usage: node <skills>/audit/scripts/app/prepare.ts [--empty]
Migrates the local data, then builds the app under the name ${BUILD}.
--empty deletes the local data in ${DATA} first: stop the server before.`;

// ほかの版に見えるように name を変えて作るときは、サーバを止めてから呼び、出し直す。cwd は、ビルドするフォルダ(既定は今の所)
export function build(name: string, shell: Shell = realShell, cwd?: string): void {
  const command = [`${BUILD_ID_ENV}=${name}`, "npx", "vite", "build", "--mode", "preview"];
  shell.read("env", command, cwd);
}

// 手元のデータの形を、今の版にそろえる
export function migrate(shell: Shell, cwd?: string): void {
  shell.read("npm", ["run", "-s", "db:migrate"], cwd);
}

export function prepare(shell: Shell): void {
  migrate(shell);
  build(BUILD, shell);
}

export function prepareEmpty(shell: Shell): void {
  shell.read("rm", ["-rf", DATA]);
  prepare(shell);
}

export function main(args: string[], shell: Shell): number {
  const parsed = readArgs(
    { empty: { type: "boolean" } },
    ({ positionals }) => positionals.length === 0,
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    if (parsed.values.empty) prepareEmpty(shell);
    else prepare(shell);
    console.log(`Built as ${BUILD}`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
