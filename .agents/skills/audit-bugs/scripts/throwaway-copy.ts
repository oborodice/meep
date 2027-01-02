// スクリプトを本当に動かしても、外に何も出ない写しを作る。写しの origin は、手元のフォルダにする。
// 本物の gh は、そのような origin からは(GH_REPO がなければ)GitHub のリポジトリを決められず、何も送らずに失敗する
import { existsSync, rmSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { mainCheckout, prepareWorktree } from "../../working-rules/scripts/worktree.ts";

const USAGE = `usage: node <skills>/audit-bugs/scripts/throwaway-copy.ts <folder>
Copies this repository, as last committed, into <folder>/repo, with <folder>/origin.git as its origin.
<folder>/bin/gh is the copy's stand-in for gh, used only where <folder>/bin is first in PATH.`;

const STAND_IN = join(import.meta.dirname, "../../smoke-test/scripts/stand-in-for-gh.ts");

// 写しの中の、gh の代わり。スキルがプロジェクトの中にあれば、写しのもの(試すために変えてよい)、なければ、今のスキルのもの
function standInFor(top: string, copy: string, exists: typeof existsSync): string {
  const inside = relative(top, STAND_IN);
  const own = join(copy, inside);
  return !inside.startsWith("..") && exists(own) ? own : STAND_IN;
}

export function main(args: string[], shell: Shell, exists = existsSync): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const folder = resolve(parsed.positionals[0]);
  const [origin, copy, bin] = ["origin.git", "repo", "bin"].map((name) => join(folder, name));
  // 失敗したら、ここで作ったものだけを消す。残すと、同じフォルダではもう作れない
  const made = [origin, copy, bin].filter((path) => !exists(path));
  try {
    const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
    const trunk = defaultBranch(shell);
    // 履歴の浅い clone の worktree から直に写すと、どこで切れているかの印が抜け、履歴を読めない
    shell.read("git", ["clone", "-q", "--bare", mainCheckout(shell), origin]);
    // 今のコミットを、写しの既定のブランチにする。--update-shallow がないと、そのブランチと別のところで切れている履歴を、git は黙って取り寄せない
    shell.read("git", [
      "--git-dir",
      origin,
      "fetch",
      "-q",
      "--update-shallow",
      top,
      `+HEAD:refs/heads/${trunk}`,
    ]);
    // 元の checkout で、ほかのブランチを取り出していても
    shell.read("git", ["--git-dir", origin, "symbolic-ref", "HEAD", `refs/heads/${trunk}`]);
    shell.read("git", ["clone", "-q", origin, copy]);
    // アドレスを書いた push や fetch も、git が断る。写しの worktree にも効く
    shell.read("git", ["-C", copy, "config", "protocol.allow", "never"]);
    shell.read("git", ["-C", copy, "config", "protocol.file.allow", "always"]);
    prepareWorktree(shell, top, copy, exists);
    shell.read("mkdir", [bin]);
    shell.read("ln", ["-s", standInFor(top, copy, exists), join(bin, "gh")]);
    console.log(copy);
    return 0;
  } catch (error) {
    printFailure(error);
    for (const path of made) rmSync(path, { recursive: true, force: true });
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、動いているコマンドが止まった後に、作りかけを消してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
