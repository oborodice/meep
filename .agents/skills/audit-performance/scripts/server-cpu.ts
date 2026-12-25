// 画面・外部用の API・定期処理が、Worker の CPU をどれだけ使うかを、メモが少ないときと多いときで比べて出す
import { DAY_MS } from "#shared/time";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import * as app from "../../audit/scripts/app.ts";
import { runDailyJobs } from "../../audit/scripts/daily-jobs.ts";
import { BUILD } from "../../audit/scripts/prepare.ts";
import { fillD1 } from "./fill-d1.ts";
import { DAYS_TO_FIRST_EXPIRY, FEW, lastSeq, MANY } from "./large-data.ts";
import { initOf, measuredRequests, putImages, type Api, type Sent } from "./requests.ts";
import { runOnPort } from "./run-on-port.ts";
import { median, spread, table } from "./table.ts";
import { startProfiled, type CpuTime } from "./worker-profile.ts";

const USAGE = `usage: node .claude/skills/audit-performance/scripts/server-cpu.ts <port>
Builds the app, then prints the Worker's CPU time for each request and the daily jobs, in ms: the median
(shortest-longest) of several runs, with ${FEW} and with ${MANY} memos. It is counted in steps of 2 ms.
It deletes this checkout's local data (.cloudflare/state) first. Takes two to three minutes.`;

const RUNS = 5;
// 何に使ったかを出す、一番長くかかったものの数と、その中の関数の数
const EXPLAINED = 3;
const FUNCTIONS = 4;

export type Timed = { name: string; few: CpuTime[]; many: CpuTime[] };

async function timesWith(port: number, memos: number): Promise<Map<string, CpuTime[]>> {
  const now = Date.now();
  const data = fillD1(memos, now);
  const { server, cpuTime, close } = await startProfiled(() => app.startServer(port));
  const appHeaders = { [app.BUILD_HEADER]: BUILD };
  const signedIn = await fetch(`${server.url}/api/app/auth/sign-in`, {
    method: "POST",
    body: JSON.stringify({ passphrase: app.PASSPHRASE }),
    headers: { ...appHeaders, "content-type": "application/json" },
  });
  const cookie = signedIn.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error(`Not signed in: ${signedIn.status}`);
  const headers = {
    app: { ...appHeaders, cookie },
    v1: { authorization: `Bearer ${app.API_TOKEN}` },
  };

  const times = new Map<string, CpuTime[]>();
  // 初めの1回は、コードを読み込んで整える時間が入るため、捨てる
  const repeat = async (name: string, run: (n: number) => Promise<unknown>) => {
    const all: CpuTime[] = [];
    for (let n = 0; n <= RUNS; n++) all.push(await cpuTime(() => run(n)));
    times.set(name, all.slice(1));
  };
  const send = (sent: Sent, api: Api) =>
    fetch(`${server.url}${sent.path}`, initOf(sent, headers[api]));
  for (const { name, api, request } of measuredRequests(lastSeq(data), app.PASSPHRASE)) {
    await repeat(name, async (n) => {
      const response = await send(request(n), api);
      const text = await response.text();
      if (!response.ok) throw new Error(`${name}: ${response.status} ${text}`);
    });
  }
  await putImages(data.memos, (sent) => send(sent, "app"));
  // 1日ずつ進め、毎回、1日分のメモの期限が来るようにする
  await repeat("the daily jobs", (n) =>
    runDailyJobs(server.url, now + (DAYS_TO_FIRST_EXPIRY + n) * DAY_MS),
  );
  close();
  await server.stop();
  return times;
}

export function report(timed: Timed[]): string {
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
    table([["CPU time, ms", `${FEW} memos`, `${MANY} memos`], ...rows]),
    `Where the longest spend it, with ${MANY} memos:`,
    ...longest,
  ].join("\n");
}

async function measureAll(port: number): Promise<Timed[]> {
  const few = await timesWith(port, FEW);
  const many = await timesWith(port, MANY);
  return [...few].map(([name, times]) => ({ name, few: times, many: many.get(name)! }));
}

export const main = (
  args: string[],
  shell: Shell,
  measure: (port: number) => Promise<Timed[]> = measureAll,
): Promise<number> =>
  runOnPort({ usage: USAGE, args, shell }, async (port) => report(await measure(port)));

// プロファイラやサーバが残っていても終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
