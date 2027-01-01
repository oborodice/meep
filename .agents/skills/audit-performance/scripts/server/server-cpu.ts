// 画面・API・定期処理が、Worker の CPU をどれだけ使うかを、中身が少ないときと多いときで比べて出す
import { type App, readApp, type ReadApp } from "../app-file.ts";
import { runOnPort } from "../run-on-port.ts";
import { median, spread, table } from "../table.ts";
import { connectProfiler, type CpuTime } from "./worker-profile.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/server/server-cpu.ts <port>
Builds the app, then prints the Worker's CPU time for each request and job, in ms: the median
(shortest-longest) of several runs, with little and with large data. It is counted in steps of 2 ms.
It deletes this checkout's local data first. Takes two to three minutes.`;

const RUNS = 5;
// 巡り終わるまでの長さ(分)。1つの数で約30秒だったため、余裕を見た
const MINUTES = 5;
// 何に使ったかを出す、一番長くかかったものの数と、その中の関数の数
const EXPLAINED = 3;
const FUNCTIONS = 4;

export type Timed = { name: string; few: CpuTime[]; many: CpuTime[] };
// 比べる2つの、中身の数
type Counts = Pick<App, "few" | "many">;

async function timesWith(app: App, port: number, entries: number): Promise<Map<string, CpuTime[]>> {
  const data = await app.fill(entries);
  const server = await app.start(port, MINUTES);
  try {
    const { cpuTime, close } = await connectProfiler(server.url);
    const times = new Map<string, CpuTime[]>();
    for (const { name, run, before } of await app.requests(server.url, data)) {
      await before?.();
      const all: CpuTime[] = [];
      for (let n = 0; n <= RUNS; n++) all.push(await cpuTime(() => run(n)));
      // 初めの1回は、コードを読み込んで整える時間が入るため、捨てる
      times.set(name, all.slice(1));
    }
    close();
    return times;
  } finally {
    await server.stop();
  }
}

export function report(counts: Counts, timed: Timed[]): string {
  const of = (times: CpuTime[]) => times.map(({ ms }) => ms);
  const rows = timed.map(({ name, few, many }) => [name, spread(of(few)), spread(of(many))]);
  const longest = timed
    .toSorted((a, b) => median(of(b.many)) - median(of(a.many)))
    .slice(0, EXPLAINED)
    .map(({ name, many }) => {
      const sums = new Map<string, number>();
      for (const { functions } of many)
        for (const [name, ms] of functions) sums.set(name, (sums.get(name) ?? 0) + ms);
      const total = [...sums.values()].reduce((sum, ms) => sum + ms, 0);
      const parts = [...sums]
        .toSorted(([, a], [, b]) => b - a)
        .slice(0, FUNCTIONS)
        .map(([name, ms]) => `${name} ${Math.round((ms / total) * 100)}%`);
      return `  ${name}: ${parts.join(", ")}`;
    });
  return [
    table([["CPU time, ms", `${counts.few} entries`, `${counts.many} entries`], ...rows]),
    `Where the longest spend it, with ${counts.many} entries:`,
    ...longest,
  ].join("\n");
}

async function measureAll(app: App, port: number): Promise<Timed[]> {
  const few = await timesWith(app, port, app.few);
  const many = await timesWith(app, port, app.many);
  return [...few].map(([name, times]) => ({ name, few: times, many: many.get(name)! }));
}

export const main = (
  args: string[],
  read: ReadApp = readApp,
  measure = measureAll,
): Promise<number> =>
  runOnPort(
    {
      usage: USAGE,
      args,
      read: () => read("few", "many", "prepare", "fill", "start", "requests"),
    },
    async (app, port) => report(app, await measure(app, port)),
  );

// プロファイラやサーバが残っていても終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2)));
