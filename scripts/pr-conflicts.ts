// 開いた PR のうち、今の origin/main の上へ merge するとぶつかるものを、ぶつかるファイルと並べて出す。
// main に merge した後に動かし、その merge でぶつかるようになった PR を見つける
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
import { fetchOrigin } from "./fetch-origin.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = "usage: node scripts/pr-conflicts.ts";
// gh pr list は、--limit を渡さないと30件で黙って止まる。同時に開く PR の数より、ずっと大きくしておく
export const MAX_OPEN = 1000;

interface OpenPullRequest {
  number: number;
  title: string;
  headRefOid: string;
}

interface Conflict {
  number: number;
  title: string;
  files: string[];
}

export function findConflicts(shell: Shell): Conflict[] {
  const open: OpenPullRequest[] = JSON.parse(
    shell.read("gh", [
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      String(MAX_OPEN),
      "--json",
      "number,title,headRefOid",
    ]),
  );
  // ほかの人の PR の先頭のコミットは、手元にまだないことがある
  fetchOrigin(shell, ["main", ...open.map((pr) => `pull/${pr.number}/head`)]);
  return open.flatMap(({ number, title, headRefOid }) => {
    const { succeeded, output } = shell.attempt("git", [
      // 日本語等の名前を、読める形のまま出す
      "-c",
      "core.quotePath=false",
      "merge-tree",
      // git 2.38 から使える
      "--write-tree",
      "--name-only",
      "--no-messages",
      "origin/main",
      headRefOid,
    ]);
    if (succeeded) return [];
    // ぶつかれば、初めの行に merge した木、続く行にぶつかるファイルが出る。そうでなければ、merge-tree が動けなかった
    const [tree = "", ...files] = output.split("\n").filter(Boolean);
    if (!/^[0-9a-f]+$/.test(tree)) {
      throw new Error(`git merge-tree failed for #${number}: ${output.trim()}`);
    }
    return [{ number, title, files }];
  });
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const conflicts = findConflicts(shell);
    if (conflicts.length === 0) console.log("No open pull request conflicts with origin/main.");
    for (const { number, title, files } of conflicts) {
      console.log([`#${number} ${title}`, ...files.map((file) => `  ${file}`)].join("\n"));
    }
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
