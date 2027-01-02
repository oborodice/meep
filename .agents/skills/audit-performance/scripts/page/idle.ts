// 開いたまま触らない間に何をするかと、使ううちに覚えている量が増え続けないかを出す
import { type App, readApp, type ReadApp } from "../app-file.ts";
import { scrollTo, withApp, type Opened } from "./open-app.ts";
import { costOf, memoryOf, untilQuiet, type Memory } from "./page-cost.ts";
import { runOnPort } from "../run-on-port.ts";
import { table } from "../table.ts";

// アプリが一定の間隔ですること(数秒おきの受け取り等)が、何度か入る長さ
const IDLE_S = 20;
// 初めの何回かは、使い回すものが増えるため、その後の増え方を見る
const ROUNDS = 5;

const USAGE = `usage: node <skills>/audit-performance/scripts/page/idle.ts <port>
Builds the app, then prints the requests and the work of a page that is left alone for ${IDLE_S} s, with little and
with large data, and its memory after opening and, with little data, after each of ${ROUNDS} rounds through
every screen. The CPU isn't slowed. It deletes this checkout's local data first. Takes about two minutes.`;

export type Idle = { entries: number; requests: number; busy: number; memory: Memory[] };

async function leaveAlone(
  { screens }: App,
  { newTab, signInFilled }: Opened,
  entries: number,
  rounds: number,
): Promise<Idle> {
  const tab = await newTab({ slow: false });
  await signInFilled(tab);
  const memory = [await memoryOf(tab)];
  let requests = 0;
  const count = () => void requests++;
  tab.on("request", count);
  const { busy } = await costOf(tab, () => tab.waitForTimeout(IDLE_S * 1000));
  tab.off("request", count);
  for (let round = 0; round < rounds; round++) {
    // 最後は初めと同じ画面で、出しているものの数をそろえるため、送らない
    for (const [i, goTo] of screens.entries()) {
      await goTo(tab);
      await untilQuiet(tab);
      if (i === screens.length - 1) continue;
      await scrollTo(tab, "bottom");
      await untilQuiet(tab);
    }
    memory.push(await memoryOf(tab));
  }
  return { entries, requests, busy, memory };
}

export function report(all: Idle[]): string {
  const memory = all.flatMap(({ entries, memory }) =>
    memory.map(({ megabytes, nodes }, round) => [
      round === 0 ? `${entries} entries, just opened` : `after round ${round}`,
      megabytes.toFixed(1),
      String(nodes),
    ]),
  );
  return [
    table([
      [`left alone for ${IDLE_S} s`, "requests", "busy, ms"],
      ...all.map(({ entries, requests, busy }) => [
        `${entries} entries`,
        String(requests),
        busy.toFixed(0),
      ]),
    ]),
    "",
    table([["memory", "MB", "nodes"], ...memory]),
  ].join("\n");
}

// 画面を回るのは、中身が少ない方だけ(片付け忘れたものは、中身の数によらず増えるため)
const measureAll = async (app: App, port: number): Promise<Idle[]> => [
  await withApp(app, port, app.few, (opened) => leaveAlone(app, opened, app.few, ROUNDS)),
  await withApp(app, port, app.many, (opened) => leaveAlone(app, opened, app.many, 0)),
];

export const main = (
  args: string[],
  read: ReadApp = readApp,
  measure = measureAll,
): Promise<number> =>
  runOnPort(
    {
      usage: USAGE,
      args,
      read: () => read("few", "many", "prepare", "fill", "start", "openFilled", "screens"),
      usesBrowser: true,
    },
    async (app, port) => report(await measure(app, port)),
  );

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2)));
