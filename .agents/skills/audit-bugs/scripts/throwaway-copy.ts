// スクリプトを本当に動かしても、外に何も出ない写しを作る。写しの origin は、手元のフォルダにする
import { join, resolve } from "node:path";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

const USAGE = `usage: node .claude/skills/audit-bugs/scripts/throwaway-copy.ts <folder>
Copies this repository, as last committed, into <folder>/repo, with <folder>/origin.git as its origin.`;

export function main(args: string[], shell: Shell): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const folder = resolve(parsed.positionals[0]);
  const [origin, copy] = [join(folder, "origin.git"), join(folder, "repo")];
  try {
    const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
    shell.read("git", ["clone", "-q", "--bare", top, origin]);
    // 今のコミットを、写しの main にする
    shell.read("git", ["--git-dir", origin, "branch", "-f", "main", "HEAD"]);
    shell.read("git", ["clone", "-q", "-b", "main", origin, copy]);
    shell.read("ln", ["-s", join(top, "node_modules"), join(copy, "node_modules")]);
    console.log(copy);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
