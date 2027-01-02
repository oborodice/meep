// 開いたまま触らない間に何をするかと、使ううちに覚えている量が増え続けないかを出す
import { SECOND_MS } from "#shared/time";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import * as app from "../../../../project/audit/scripts/app.ts";
import { FEW, MANY } from "../large-data.ts";
import { scrollTo, withApp, type Opened } from "./open-app.ts";
import { costOf, memoryOf, untilQuiet, type Memory } from "./page-cost.ts";
import { runOnPort } from "../run-on-port.ts";
import { table } from "../table.ts";

// 一定間隔の受け取り(sync.ts の PULL_INTERVAL_MS)が、何度か入る長さ
const IDLE_S = 20;
// 初めの何回かは、使い回すものが増えるため、その後の増え方を見る
const ROUNDS = 5;

const USAGE = `usage: node <skills>/audit-performance/scripts/page/idle.ts <port>
Builds the app, then prints the requests and the work of a page that is left alone for ${IDLE_S} s, with ${FEW} and with
${MANY} memos, and its memory after opening and, with ${FEW}, after each of ${ROUNDS} rounds through every screen.
The CPU isn't slowed. It deletes this checkout's local data (.cloudflare/state) first. Takes about two minutes.`;

export type Idle = { memos: number; requests: number; busy: number; memory: Memory[] };

async function leaveAlone(
  { newTab, signInFilled }: Opened,
  memos: number,
  rounds: number,
): Promise<Idle> {
  const tab = await newTab({ slow: false });
  await signInFilled(tab);
  const memory = [await memoryOf(tab)];
  let requests = 0;
  const count = () => void requests++;
  tab.on("request", count);
  const { busy } = await costOf(tab, () => tab.waitForTimeout(IDLE_S * SECOND_MS));
  tab.off("request", count);
  for (let round = 0; round < rounds; round++) {
    // 最後は初めと同じ画面にし、出しているカードの数をそろえる
    for (const screen of ["カテゴリ0", "ゴミ箱", "全てのメモ"]) {
      await app.goTo(tab, screen);
      await untilQuiet(tab);
      if (screen === "全てのメモ") continue;
      await scrollTo(tab, "bottom");
      await untilQuiet(tab);
    }
    memory.push(await memoryOf(tab));
  }
  return { memos, requests, busy, memory };
}

export function report(all: Idle[]): string {
  const memory = all.flatMap(({ memos, memory }) =>
    memory.map(({ megabytes, nodes }, round) => [
      round === 0 ? `${memos} memos, just opened` : `after round ${round}`,
      megabytes.toFixed(1),
      String(nodes),
    ]),
  );
  return [
    table([
      [`left alone for ${IDLE_S} s`, "requests", "busy, ms"],
      ...all.map(({ memos, requests, busy }) => [
        `${memos} memos`,
        String(requests),
        busy.toFixed(0),
      ]),
    ]),
    "",
    table([["memory", "MB", "nodes"], ...memory]),
  ].join("\n");
}

// 画面を回るのは、メモが少ない方だけ(片付け忘れたものは、メモの数によらず増えるため)
const measureAll = async (port: number): Promise<Idle[]> => [
  await withApp(port, FEW, (opened) => leaveAlone(opened, FEW, ROUNDS)),
  await withApp(port, MANY, (opened) => leaveAlone(opened, MANY, 0)),
];

export const main = (
  args: string[],
  shell: Shell,
  measure: (port: number) => Promise<Idle[]> = measureAll,
): Promise<number> =>
  runOnPort({ usage: USAGE, args, shell }, async (port) => report(await measure(port)));

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
