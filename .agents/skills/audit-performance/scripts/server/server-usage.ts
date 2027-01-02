// 画面・API・定期処理が、D1 と R2 をどれだけ使うかを、中身が少ないときと多いときで比べて出す
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { readArgs, showUsage } from "../../../working-rules/scripts/args.ts";
import { printFailure } from "../../../working-rules/scripts/failure.ts";
import { commandOf, inProject } from "../../../working-rules/scripts/project.ts";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import type { Usage } from "../../../audit/scripts/usage.ts";
import { type App, FORM, readApp, type ReadApp } from "../app-file.ts";
import { fewToMany, table } from "../table.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/server/server-usage.ts
Prints what each request and job uses of D1 and R2, with little and with large data (few -> many).
It uses a D1 and R2 of its own, in a test. Takes about a minute.`;

// 既定(5秒)では、遅い PC でデータを入れるだけで切れるため、数分待つ
export const TIMEOUT_MS = 180_000;
// テストの出力の中で、数えたものを書いた行の頭
export const RESULT = "server-usage: ";

// プロジェクトのファイルが数えたもの。bytes は、縮める前の応答の本文の大きさ
export type Counted = Usage & { name: string; entries: number; bytes: number };

const COUNTING = join(import.meta.dirname, "../../../audit/scripts/usage.ts");

// workerd の中で数えるには、Worker のテストから読み込む。数える道具は、プロジェクトの側に渡す
function testAt(path: string, counts: string): string {
  const from = dirname(inProject(path));
  const importOf = (file: string) => {
    const path = relative(from, file).split(sep).join("/");
    // 同じフォルダより下のものは、./ がないと、パッケージの名前になる
    return JSON.stringify(path.startsWith(".") ? path : `./${path}`);
  };
  return `import { it } from "vitest";
import { countUsage } from ${importOf(COUNTING)};
import { measure } from ${importOf(inProject(counts))};
it("counts", async () => {
  console.log(${JSON.stringify(RESULT)} + JSON.stringify(await measure(countUsage)));
});
`;
}

function count(shell: Shell, { path, project, counts }: App["usageTest"]): Counted[] {
  const file = inProject(path);
  if (existsSync(file)) throw new Error(`${path} exists: another run uses it, or was stopped`);
  writeFileSync(file, testAt(path, counts));
  try {
    const { succeeded, output } = shell.attempt(commandOf("vitest"), [
      "run",
      `--project=${project}`,
      `--testTimeout=${TIMEOUT_MS}`,
      // エージェントが動かすと、Vitest は、通ったテストの出力を出さないものを選ぶため、決めておく
      "--reporter=default",
      path,
    ]);
    // Vitest が、行の頭に色の印を付ける
    const lines = stripVTControlCharacters(output).split("\n");
    const line = lines.find((text) => text.startsWith(RESULT));
    if (!succeeded || !line) throw new Error(output);
    return JSON.parse(line.slice(RESULT.length)) as Counted[];
  } finally {
    rmSync(file);
  }
}

function report(counts: Pick<App, "few" | "many">, counted: Counted[]): string {
  const [few, many] = [counts.few, counts.many].map((entries) =>
    counted.filter((one) => one.entries === entries),
  );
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

export async function main(args: string[], shell: Shell, read: ReadApp = readApp): Promise<number> {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(parsed.help ? `${USAGE}\n\n${FORM}` : USAGE, parsed);
  try {
    const app = await read("few", "many", "usageTest");
    console.log(report(app, count(shell, app.usageTest)));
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
  process.exitCode = await main(process.argv.slice(2), realShell);
}
