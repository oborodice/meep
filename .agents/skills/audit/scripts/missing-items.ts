// 専門家の報告に、チェックリストのどの項目の行がないかを出す
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";

const USAGE = `usage: node .claude/skills/audit/scripts/missing-items.ts <viewpoint> <report-file>
Prints the items of the viewpoint's checklist that have no line under "## Items" in the report.`;
const SKILLS = join(import.meta.dirname, "../..");
// 項目の番号: 参照先のもの(6.2.1)か、Meep のもの(M1、B12)
const NUMBER = String.raw`(?:\d+(?:\.\d+)+|[A-Z]\d+)`;
// 行の初めに並ぶ番号。「- **6.1.1, 6.3.1**: …」
const LEADING_NUMBERS = new RegExp(String.raw`^- \**(${NUMBER}(?:, ${NUMBER})*)`);

const numbersOf = (line: string): string[] => LEADING_NUMBERS.exec(line)?.[1].split(", ") ?? [];

function checklistItems(checklist: string): string[] {
  return checklist
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .flatMap((line) => {
      const numbers = numbersOf(line);
      // 番号を読めない項目を黙って飛ばすと、見ていなくても気づけない
      if (numbers.length === 0) throw new Error(`no item number in the checklist's line: ${line}`);
      return numbers;
    });
}

function reportedItems(report: string): Set<string> {
  const lines = report.split("\n");
  const start = lines.indexOf("## Items");
  if (start === -1) throw new Error('the report has no "## Items" heading');
  const length = lines.slice(start + 1).findIndex((line) => line.startsWith("## "));
  const section = lines.slice(start + 1, length === -1 ? undefined : start + 1 + length);
  return new Set(section.flatMap(numbersOf));
}

export function main(
  args: string[],
  readFile = (path: string) => readFileSync(path, "utf8"),
): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 2, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [viewpoint, reportFile] = parsed.positionals;
  try {
    const items = checklistItems(readFile(join(SKILLS, `audit-${viewpoint}`, "checklist.md")));
    const reported = reportedItems(readFile(reportFile));
    const missing = items.filter((item) => !reported.has(item));
    if (missing.length === 0) {
      console.log(`All ${items.length} items have a line.`);
      return 0;
    }
    console.log(`${missing.length} of ${items.length} items have no line: ${missing.join(", ")}`);
    return 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
