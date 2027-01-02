// 開いた PR のうち、今の既定のブランチの上へ merge するとぶつかるものを、ぶつかるファイルと並べて出す。
// 比べられない PR があっても止まらず、わけを出して、残りを比べる。
// そこに merge した後に動かし、その merge でぶつかるようになった PR を見つける
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { defaultBranch } from "../../working-rules/scripts/default-branch.ts";
import { fetchOrigin } from "../../working-rules/scripts/fetch-origin.ts";
import { readList } from "../../working-rules/scripts/github-list.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = "usage: node <skills>/merge-pr/scripts/pr-conflicts.ts";
const PULL_REQUESTS = ".[] | {number, title, head: .head.sha}";

interface OpenPullRequest {
  number: number;
  title: string;
  head: string;
}

// failure は、比べられなかったわけ
type Finding = { number: number; title: string } & ({ files: string[] } | { failure: string });

export function findConflicts(shell: Shell): Finding[] {
  const open = readList<OpenPullRequest>(shell, "pulls?state=open&per_page=100", PULL_REQUESTS);
  // ほかの人の PR の先頭のコミットは、手元にまだないことがある
  const trunk = defaultBranch(shell);
  fetchOrigin(shell, [trunk, ...open.map((pr) => `pull/${pr.number}/head`)]);
  return open.flatMap(({ number, title, head }) => {
    const { succeeded, output } = shell.attempt("git", [
      // 日本語等の名前を、読める形のまま出す
      "-c",
      "core.quotePath=false",
      "merge-tree",
      // git 2.38 から使える
      "--write-tree",
      "--name-only",
      "--no-messages",
      `origin/${trunk}`,
      head,
    ]);
    if (succeeded) return [];
    // ぶつかれば、初めの行に merge した木、続く行にぶつかるファイルが出る。そうでなければ、merge-tree が動けなかった
    const [tree = "", ...files] = output.split("\n").filter(Boolean);
    const wasCompared = /^[0-9a-f]+$/.test(tree);
    return [{ number, title, ...(wasCompared ? { files } : { failure: output.trim() }) }];
  });
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const findings = findConflicts(shell);
    if (findings.length === 0)
      console.log(`No open pull request conflicts with origin/${defaultBranch(shell)}.`);
    for (const finding of findings) {
      const details =
        "files" in finding
          ? finding.files
          : ["couldn't be compared:", ...finding.failure.split("\n")];
      const lines = details.map((line) => `  ${line}`);
      console.log([`#${finding.number} ${finding.title}`, ...lines].join("\n"));
    }
    return findings.some((finding) => "failure" in finding) ? 1 : 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
