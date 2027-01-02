// 新しい端末でサインインし、サーバの全ての中身を受け取るまでに、どれだけかかるかを、中身の数を変えて出す
import { setTimeout } from "node:timers/promises";
import { type App, readApp, type ReadApp } from "../app-file.ts";
import { runOnPort } from "../run-on-port.ts";
import { table } from "../table.ts";
import { withApp, type Opened } from "./open-app.ts";
import { costOf, type Cost } from "./page-cost.ts";

// 間の数でも測り、かかる時間が、中身の数に比例するか、その2乗かを見分けられるようにする
const countsOf = ({ few, many }: App) => [few, many / 4, many];

// 終わらなければ、あきらめる。上限(SKILL.md の The limits)の何倍もかかると分かれば足りる
const GIVE_UP_MS = 100_000;

const USAGE = `usage: node <skills>/audit-performance/scripts/page/first-sync.ts <port>
Builds the app, then prints how long a new device takes from signing in until what it waits for has arrived,
such as the first entry, in ms, with little data, a quarter of the large and the large. Each is measured once,
for at most ${GIVE_UP_MS / 1000} s, and the CPU isn't slowed: a phone takes longer.
It deletes this checkout's local data first. Takes about three minutes.`;

// 待つものの名前と、それが来るまで(ミリ秒)
type Done = { arrivals: Record<string, number>; cost: Cost };
// done は、あきらめる前に終わったときだけある
export type Synced = { entries: number; done?: Done };

async function firstSync(app: App, { url, data, newTab }: Opened): Promise<Done | undefined> {
  const tab = await newTab({ slow: false });
  await tab.goto(url);
  async function measure(): Promise<Done> {
    let arrivals: Record<string, number> = {};
    const cost = await costOf(tab, async () => {
      const start = performance.now();
      await app.signIn(tab);
      const times = Object.entries(app.arrivals).map(async ([name, arrive]) => {
        await arrive(tab, data);
        return [name, performance.now() - start] as const;
      });
      arrivals = Object.fromEntries(await Promise.all(times));
    });
    return { arrivals, cost };
  }
  // 画面が止まっている間は、画面への問い合わせも返らないため、外の時計であきらめる
  return await Promise.race([measure(), setTimeout(GIVE_UP_MS, undefined)]);
}

// names は、待つものの名前
export function report(names: string[], all: Synced[]): string {
  const gaveUp = [`over ${GIVE_UP_MS}`, ...names.slice(1).map(() => "?"), "?", "?"];
  return table([
    ["entries", ...names, "longest stop", "busy"],
    ...all.map(({ entries, done }) => [
      String(entries),
      ...(done
        ? [...names.map((name) => done.arrivals[name]!), done.cost.longest, done.cost.busy].map(
            (value) => value.toFixed(0),
          )
        : gaveUp),
    ]),
  ]);
}

async function measureAll(app: App, port: number): Promise<Synced[]> {
  const all: Synced[] = [];
  for (const entries of countsOf(app)) {
    const done = await withApp(app, port, entries, (opened) => firstSync(app, opened));
    all.push({ entries, done });
  }
  return all;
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
      read: () => read("few", "many", "prepare", "fill", "start", "signIn", "arrivals"),
      usesBrowser: true,
    },
    async (app, port) => report(Object.keys(app.arrivals), await measure(app, port)),
  );

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2)));
