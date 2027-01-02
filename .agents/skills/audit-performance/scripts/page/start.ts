// アプリを開くのに、何をどれだけ読み、どれだけ待つかを、メモが少ないときと多いときで比べて出す
import { gzipSync } from "node:zlib";
import type { Page } from "playwright";
import { realShell, type Shell } from "../../../working-rules/scripts/shell.ts";
import * as app from "../../../../project/audit/scripts/app.ts";
import { FEW, MANY } from "../large-data.ts";
import { withApp, type Opened } from "./open-app.ts";
import { startOf, type Start } from "./page-cost.ts";
import { runOnPort } from "../run-on-port.ts";
import { median, spread, table } from "../table.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/page/start.ts <port> [--slowdown <times>]
Builds the app, then prints what the first visit downloads (gzip) and runs, and how long each way of opening the
app takes with the CPU as slow as a phone's, with ${FEW} and with ${MANY} memos: the median (shortest-longest)
of several runs, in ms, and offline once. The network is this computer's: add the time of the download yourself.
--slowdown slows the CPU that many times instead of measuring how many a phone needs.
It deletes this checkout's local data (.cloudflare/state) first. Takes three to five minutes.`;

const RUNS = 3;
// サインインの画面の、パスフレーズの欄
const SIGN_IN = 'input[type="password"]';

// 初めて開いたときに届いたファイル。ran は、サインインしてメモが出るまでに動いた割合(JS だけ)
type Downloaded = { path: string; gzip: number; ran?: number };

type Range = { startOffset: number; endOffset: number; count: number };
// 動いた文字の割合。範囲は、外側から内側の順に並び、内側の回数が勝つ
export function ranShare(length: number, functions: { ranges: Range[] }[]): number {
  const ran = new Uint8Array(length);
  for (const { ranges } of functions)
    for (const { startOffset, endOffset, count } of ranges)
      ran.fill(count > 0 ? 1 : 0, startOffset, endOffset);
  return ran.reduce((sum, one) => sum + one, 0) / length;
}

export type Opening = Record<"first" | "again" | "offline", Start[]>;
export type Measured = { downloads: Downloaded[]; precache: number; few: Opening; many: Opening };

const gzipped = async (url: string) =>
  gzipSync(Buffer.from(await (await fetch(url)).arrayBuffer()), { level: 9 }).length;

// 届くファイルは、メモの数で変わらない
async function downloadsOf({
  url,
  newTab,
}: Opened): Promise<Pick<Measured, "downloads" | "precache">> {
  const tab = await newTab();
  const paths = new Set<string>();
  // 画面が頼んだものだけ。Service Worker が後ろで読むものは、下で別に数える
  tab.on("request", (request) => {
    const { origin, pathname } = new URL(request.url());
    if (origin === url && !request.serviceWorker()) paths.add(pathname);
  });
  await tab.coverage.startJSCoverage();
  await tab.goto(url);
  await app.signIn(tab);
  await tab.locator(app.CARD).first().waitFor();
  const files = [...paths].filter((path) => !path.startsWith("/api/"));
  const ran = new Map(
    (await tab.coverage.stopJSCoverage()).map(({ url, source, functions }) => [
      new URL(url).pathname,
      ranShare(source?.length ?? 0, functions),
    ]),
  );
  await app.reloadWithServiceWorker(tab);
  const cached = await tab.evaluate(async () => {
    const opened = await Promise.all((await caches.keys()).map((name) => caches.open(name)));
    const requests = await Promise.all(opened.map((cache) => cache.keys()));
    return requests.flat().map(({ url }) => url);
  });
  const sizes = await Promise.all(cached.map(gzipped));
  return {
    downloads: await Promise.all(
      files.map(async (path) => ({ path, gzip: await gzipped(url + path), ran: ran.get(path) })),
    ),
    precache: sizes.reduce((sum, size) => sum + size, 0),
  };
}

async function openings({ url, newTab, signInFilled }: Opened): Promise<Opening> {
  const first: Start[] = [];
  let tab: Page | undefined;
  for (let i = 0; i < RUNS; i++) {
    await tab?.context().close();
    tab = await newTab();
    first.push(await startOf(tab, () => tab!.goto(url), SIGN_IN));
  }
  await signInFilled(tab!);
  const again: Start[] = [];
  for (let i = 0; i < RUNS; i++) again.push(await startOf(tab!, () => tab!.reload(), app.CARD));
  await tab!.context().setOffline(true);
  // 通信を待つ所があれば、1回でも大きく違うため、1回だけ測る
  const offline = [await startOf(tab!, () => tab!.reload(), app.CARD)];
  return { first, again, offline };
}

export function report({ downloads, precache, few, many }: Measured): string {
  const kB = (bytes: number) => (bytes / 1000).toFixed(1);
  const total = downloads.reduce((sum, { gzip }) => sum + gzip, 0);
  const files = downloads
    .toSorted((a, b) => b.gzip - a.gzip)
    .map(({ path, gzip, ran }) => [
      path,
      kB(gzip),
      ran === undefined ? "" : `${Math.round(ran * 100)}%`,
    ]);
  const starts = (name: string, key: keyof Opening) =>
    [few, many].map((opening, i) => {
      const all = opening[key];
      const times = (["shown", "paint", "free", "longest"] as const).map((what) =>
        spread(all.map((start) => start[what])),
      );
      const shift = median(all.map((start) => start.shift)).toFixed(3);
      return [i === 0 ? name : "", String([FEW, MANY][i]), ...times, shift];
    });
  return [
    table([["first visit, until the memos show", "kB", "run"], ...files, ["total", kB(total), ""]]),
    `Kept by the Service Worker for opening offline: ${kB(precache)} kB`,
    "",
    table([
      ["opening", "memos", "shown", "largest paint", "free", "longest stop", "shift"],
      ...starts("first visit", "first"),
      ...starts("again", "again"),
      ...starts("offline", "offline"),
    ]),
  ].join("\n");
}

async function measureAll(port: number): Promise<Measured> {
  const few = await withApp(port, FEW, async (opened) => ({
    ...(await downloadsOf(opened)),
    few: await openings(opened),
  }));
  return { ...few, many: await withApp(port, MANY, openings) };
}

export const main = (
  args: string[],
  shell: Shell,
  measure: (port: number) => Promise<Measured> = measureAll,
): Promise<number> =>
  runOnPort({ usage: USAGE, args, shell, slows: true }, async (port) =>
    report(await measure(port)),
  );

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2), realShell));
