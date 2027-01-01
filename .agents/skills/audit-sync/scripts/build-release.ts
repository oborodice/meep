// 出した版(タグ)をビルドし、今のビルドと置き換える。今のスクリプトのまま、古い版のアプリを相手にできる(できないことは ../trying-out.md)
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { withWorktree } from "../../working-rules/scripts/worktree.ts";
import { build, BUILD, migrate } from "../../audit/scripts/app/prepare.ts";

const USAGE = `usage: node <skills>/audit-sync/scripts/build-release.ts <tag>
Migrates the local data, then builds the app as it was at <tag>, under the name ${BUILD},
and puts it in place of the present build. Stop the server before.`;

// vite preview が読む、ビルドの出力
const OUTPUT = ".cloudflare/output";

export function main(
  args: string[],
  shell: Shell,
  makeTemp = () => mkdtempSync(join(tmpdir(), "build-release-")),
): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [tag] = parsed.positionals;
  try {
    const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
    // データの形は、今の版のものにしてよい(マイグレーションは足すだけなので、古い版も動く)
    migrate(shell, top);
    const dir = makeTemp();
    withWorktree(shell, top, tag, dir, () => {
      // その版のパッケージでビルドする。install のスクリプト(テストの Chromium・コミットの前の処理)は、ビルドには要らない
      shell.read("npm", ["ci", "--loglevel=error", "--ignore-scripts"], dir);
      build(BUILD, shell, dir);
      shell.read("rm", ["-rf", join(top, OUTPUT)]);
      shell.read("cp", ["-R", join(dir, OUTPUT), join(top, OUTPUT)]);
    });
    console.log(`Built ${tag} as ${BUILD}`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、動いているコマンドが止まった後に worktree を消してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
