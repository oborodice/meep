// 新しい worktree の中で動かすと、渡した checkout の node_modules を写すか、入れ直す。worktree を作るスキルのスクリプトが動かす
import { readArgs, showUsage } from "../../../scripts/args.ts";
import { printFailure } from "../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../scripts/shell.ts";
import { copyPackages } from "../../../scripts/worktree.ts";

const USAGE = `usage: node .agents/project/working-rules/prepare-worktree.ts <checkout>
Run in a new worktree, it copies node_modules from <checkout>, or installs the packages.`;

// path は、動かしたフォルダ。終わりの番号を返す
export function main(args: string[], shell: Shell, path: string): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    copyPackages(shell, read.positionals[0], path);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、動いているコマンドが止まるのを待ち、写せなかったのと取り違えずに終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell, process.cwd());
}
