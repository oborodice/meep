// 新しい端末でサインインし、サーバの全てのメモを受け取るまでに、どれだけかかるかを、メモの数を変えて出す
import { setTimeout } from "node:timers/promises";
import { SECOND_MS } from "#shared/time";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import * as app from "../../../../project/audit/scripts/app.ts";
import { untilStored } from "../../../../project/audit/scripts/contents.ts";
import { FEW, MANY, memoId } from "../large-data.ts";
import { withApp, type Opened } from "./open-app.ts";
import { costOf, type Cost } from "./page-cost.ts";
import { runOnPort } from "../run-on-port.ts";
import { table } from "../table.ts";

// 間の数でも測り、かかる時間が、メモの数に比例するか、その2乗かを見分けられるようにする
const COUNTS = [FEW, MANY / 4, MANY];

// 終わらなければ、あきらめる。上限(SKILL.md の The limits)の何倍もかかると分かれば足りる
const GIVE_UP_S = 100;

const USAGE = `usage: node <skills>/audit-performance/scripts/page/first-sync.ts <port>
Builds the app, then prints how long a new device takes from signing in until it shows a first memo,
shows the newest and has stored all, in ms, with ${COUNTS.join(", ")} memos. Each is measured once, for at
most ${GIVE_UP_S} s, and the CPU isn't slowed: a phone takes longer.
It deletes this checkout's local data (.cloudflare/state) first. Takes about three minutes.`;

// 1件目が出る・一番新しいものが出る・全て保存し終えるまで(ミリ秒)。アプリは、少しずつ保存し、終わってから1度に出すため、保存し終えるほうが先になる
type Done = { first: number; newest: number; stored: number; cost: Cost };
// done は、あきらめる前に終わったときだけある
export type Synced = { memos: number; done?: Done };

async function firstSync({ url, seq, newTab }: Opened): Promise<Done | undefined> {
  const tab = await newTab({ slow: false });
  await tab.goto(url);
  async function measure(): Promise<Done> {
    let times: number[] = [];
    const cost = await costOf(tab, async () => {
      const start = performance.now();
      await app.signIn(tab);
      const ends = [
        tab.locator(app.CARD).first().waitFor(),
        app.cardWithId(tab, memoId(0)).waitFor(),
        untilStored(tab, seq),
      ];
      times = await Promise.all(ends.map((end) => end.then(() => performance.now() - start)));
    });
    const [first, newest, stored] = times as [number, number, number];
    return { first, newest, stored, cost };
  }
  // 画面が止まっている間は、画面への問い合わせも返らないため、外の時計であきらめる
  const giveUp = setTimeout(GIVE_UP_S * SECOND_MS, undefined);
  return await Promise.race([measure(), giveUp]);
}

export const report = (all: Synced[]): string =>
  table([
    ["memos", "first memo shown", "newest shown", "all stored", "longest stop", "busy"],
    ...all.map(({ memos, done }) => [
      String(memos),
      ...(done
        ? [done.first, done.newest, done.stored, done.cost.longest, done.cost.busy].map((value) =>
            value.toFixed(0),
          )
        : [`over ${GIVE_UP_S * SECOND_MS}`, "?", "?", "?", "?"]),
    ]),
  ]);

async function measureAll(port: number): Promise<Synced[]> {
  const all: Synced[] = [];
  for (const memos of COUNTS) all.push({ memos, done: await withApp(port, memos, firstSync) });
  return all;
}

export const main = (
  args: string[],
  shell: Shell,
  measure: (port: number) => Promise<Synced[]> = measureAll,
): Promise<number> =>
  runOnPort({ usage: USAGE, args, shell }, async (port) => report(await measure(port)));

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
