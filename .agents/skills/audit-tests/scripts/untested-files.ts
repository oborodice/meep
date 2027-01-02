// 自分の名前のテストがないファイルを、それを直に使うテストと並べる
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { codeFiles } from "../../audit/scripts/code/code-files.ts";
import { isTest, readSource } from "../../working-rules/scripts/files.ts";
import { ownTests, testsFor } from "./tests-of.ts";

const USAGE = `usage: node <skills>/audit-tests/scripts/untested-files.ts
Lists the files of code without a test of their own name, longest first, each with the tests that
import it.`;

const lineCount = (text: string) => text.trimEnd().split("\n").length;

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const files = codeFiles(shell);
    const sources = files.filter((path) => !isTest(path));
    const untested = sources
      .filter((source) => ownTests(source, files).length === 0)
      .map((source) => ({
        source,
        lines: lineCount(readFile(source)),
        importers: testsFor(source, files, readFile),
      }))
      .sort((a, b) => b.lines - a.lines);
    for (const { source, lines, importers } of untested)
      console.log(`${lines} ${source}: ${importers.join(", ") || "no test imports it"}`);
    console.log(`${untested.length} of ${sources.length} files have no test of their own.`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
