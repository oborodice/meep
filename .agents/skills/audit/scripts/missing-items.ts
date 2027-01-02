// 専門家の報告に、基準のどの項目の行がないかを出す
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { type ReadFile, readSource } from "../../working-rules/scripts/files.ts";
import { type Criteria, readCriteria } from "./criteria.ts";
import { numbersOf } from "./item-numbers.ts";

const USAGE = `usage: node <skills>/audit/scripts/missing-items.ts <viewpoint> <report-file>
Prints the items of the viewpoint's criteria that have no line under "## Items" in the report.`;

function numbersIn({ sections }: Criteria): string[] {
  return [...sections.values()]
    .flatMap(({ items }) => items)
    .flatMap((item) => {
      const numbers = numbersOf(item);
      // 番号を読めない項目を黙って飛ばすと、見ていなくても気づけない
      if (numbers.length === 0) throw new Error(`no item number in the criteria's line: ${item}`);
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

export function main(args: string[], readFile: ReadFile = readSource): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 2, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [viewpoint, reportFile] = parsed.positionals;
  try {
    const items = numbersIn(readCriteria(viewpoint, readFile));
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
