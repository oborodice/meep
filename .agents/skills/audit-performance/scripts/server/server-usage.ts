// 画面・外部用の API・定期処理が、D1 と R2 をどれだけ使うかを、メモが少ないときと多いときで比べて出す
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";
import { readArgs, showUsage } from "../../../working-rules/scripts/args.ts";
import { printFailure } from "../../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import { FEW, MANY } from "../large-data.ts";
import { RESULT, type Counted } from "./requests.ts";
import { fewToMany, table } from "../table.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/server/server-usage.ts
Prints what each request and the daily jobs use of D1 and R2, with ${FEW} and with ${MANY} memos (few -> many).
It uses a D1 and R2 of its own, in a test. Takes about a minute.`;

// workerd の中で動かすには、worker/ のテストから読み込む。中身は、型を確かめられるよう、スキルのファイルに置く
const TEST = "worker/audit-performance-usage.integration.test.ts";
const COUNTING = "../.agents/skills/audit-performance/scripts/server/server-usage.worker.ts";
// 既定(5秒)では、遅い PC でデータを入れるだけで切れるため、数分待つ
export const TIMEOUT_MS = 180_000;

function count(shell: Shell): Counted[] {
  if (existsSync(TEST)) throw new Error(`${TEST} exists: another run uses it, or was stopped`);
  writeFileSync(TEST, `import "${COUNTING}";\n`);
  try {
    const { succeeded, output } = shell.attempt("npx", [
      "vitest",
      "run",
      "--project=worker",
      `--testTimeout=${TIMEOUT_MS}`,
      // エージェントが動かすと、Vitest は、通ったテストの出力を出さないものを選ぶため、決めておく
      "--reporter=default",
      TEST,
    ]);
    // Vitest が、行の頭に色の印を付ける
    const lines = stripVTControlCharacters(output).split("\n");
    const line = lines.find((text) => text.startsWith(RESULT));
    if (!succeeded || !line) throw new Error(output);
    return JSON.parse(line.slice(RESULT.length)) as Counted[];
  } finally {
    rmSync(TEST);
  }
}

function report(counted: Counted[]): string {
  const [few, many] = [FEW, MANY].map((memos) => counted.filter((one) => one.memos === memos));
  const r2 = ({ r2 }: Counted) =>
    Object.entries(r2)
      .map(([name, times]) => `${name} ${times}`)
      .join(", ") || "-";
  const rows = few.map((less, i) => {
    const more = many[i];
    const both = (value: (one: Counted) => number | string) => fewToMany(value(less), value(more));
    return [
      less.name,
      both((one) => one.queries),
      both((one) => one.statements),
      both((one) => one.rowsRead),
      both((one) => one.rowsWritten),
      both(r2),
      both((one) => (one.bytes / 1000).toFixed(1)),
    ];
  });
  const heading = [
    "request",
    "queries",
    "statements",
    "rows read",
    "rows written",
    "R2",
    "answer, kB",
  ];
  const uncounted = new Set(counted.flatMap((one) => one.uncounted));
  const missing = [...uncounted].map((sql) => `Rows not counted: ${sql}`);
  return [table([heading, ...rows]), ...missing].join("\n");
}

export function main(args: string[], shell: Shell): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    console.log(report(count(shell)));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、テストが止まった後に、置いたテストを消してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
