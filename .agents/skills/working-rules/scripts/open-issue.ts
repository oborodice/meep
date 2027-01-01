// ラベルを1つ付けて issue を開き、その場所を出す。決めたラベルがなければ、開かずに止まる
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
import { sendToGitHub } from "./github-send.ts";
import { isLabel, LABELS } from "./labels.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = `usage: node <skills>/working-rules/scripts/open-issue.ts --label <label> <body-file> '<title>'
Opens an issue with that label and prints its address.
--label is one of ${LABELS.join(", ")}: <skills>/working-rules/records.md says which.`;

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs(
    { label: { type: "string" } },
    ({ values, positionals }) => positionals.length === 2 && isLabel(values.label),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const [body, title] = read.positionals;
  // -F は @ の後のファイルの中身を送り、-f は値を文字のまま送る
  const content = ["-F", `body=@${body}`, "-f", `title=${title}`];
  try {
    console.log(sendToGitHub(shell, "issues", [...content, "-f", `labels[]=${read.values.label}`]));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
