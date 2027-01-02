// アプリを開くのに、何をどれだけ読み、どれだけ待つかを、中身が少ないときと多いときで比べて出す
import { gzipSync } from "node:zlib";
import type { Page } from "playwright";
import { hasServiceWorker, reloadWithServiceWorker } from "../../../audit/scripts/app/app.ts";
import { type App, readApp, type ReadApp } from "../app-file.ts";
import { withApp, type Opened } from "./open-app.ts";
import { startOf, untilQuiet, type Start } from "./page-cost.ts";
import { runOnPort } from "../run-on-port.ts";
import { median, spread, table } from "../table.ts";

const USAGE = `usage: node <skills>/audit-performance/scripts/page/start.ts <port> [--slowdown <times>]
Builds the app, then prints what the first visit downloads (gzip) and runs, and how long each way of opening the
app takes with the CPU as slow as a phone's, with little and with large data: the median (shortest-longest)
of several runs, in ms, and offline once, if the app has a Service Worker. The network is this computer's: add the time of the download yourself.
--slowdown slows the CPU that many times instead of measuring how many a phone needs.
It deletes this checkout's local data first. Takes three to five minutes.`;

const RUNS = 3;

// 初めて開いたときに届いたファイル。ran は、サインインして中身が出るまでに動いた割合(JS だけ)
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
// precache は、Service Worker がなければ、ない
export type Measured = {
  downloads: Downloaded[];
  precache?: number;
  few: Opening;
  many: Opening;
};
// 比べる2つの、中身の数
type Counts = Pick<App, "few" | "many">;

const gzipped = async (url: string) =>
  gzipSync(Buffer.from(await (await fetch(url)).arrayBuffer()), { level: 9 }).length;

// 届くファイルは、中身の数で変わらない
async function downloadsOf(
  app: App,
  { url, newTab }: Opened,
): Promise<Pick<Measured, "downloads" | "precache">> {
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
  await tab.locator(app.entry).first().waitFor();
  const files = [...paths].filter((path) => !path.startsWith("/api/"));
  const ran = new Map(
    (await tab.coverage.stopJSCoverage()).map(({ url, source, functions }) => [
      new URL(url).pathname,
      ranShare(source?.length ?? 0, functions),
    ]),
  );
  const downloads = await Promise.all(
    files.map(async (path) => ({ path, gzip: await gzipped(url + path), ran: ran.get(path) })),
  );
  // 登録は、読み込みの後のことがある
  await untilQuiet(tab);
  if (!(await hasServiceWorker(tab))) return { downloads };
  await reloadWithServiceWorker(tab);
  const cached = await tab.evaluate(async () => {
    const opened = await Promise.all((await caches.keys()).map((name) => caches.open(name)));
    const requests = await Promise.all(opened.map((cache) => cache.keys()));
    return requests.flat().map(({ url }) => url);
  });
  const sizes = await Promise.all(cached.map(gzipped));
  return {
    downloads,
    precache: sizes.reduce((sum, size) => sum + size, 0),
  };
}

async function openings(app: App, { url, newTab, signInFilled }: Opened): Promise<Opening> {
  const first: Start[] = [];
  let tab: Page | undefined;
  for (let i = 0; i < RUNS; i++) {
    await tab?.context().close();
    tab = await newTab();
    first.push(await startOf(tab, () => tab!.goto(url), app.firstScreen));
  }
  await signInFilled(tab!);
  const again: Start[] = [];
  for (let i = 0; i < RUNS; i++) again.push(await startOf(tab!, () => tab!.reload(), app.entry));
  if (!(await hasServiceWorker(tab!))) return { first, again, offline: [] };
  await tab!.context().setOffline(true);
  // 通信を待つ所があれば、1回でも大きく違うため、1回だけ測る
  const offline = [await startOf(tab!, () => tab!.reload(), app.entry)];
  return { first, again, offline };
}

export function report(counts: Counts, { downloads, precache, few, many }: Measured): string {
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
      const entries = String([counts.few, counts.many][i]);
      if (all.length === 0) return [i === 0 ? name : "", entries, "-", "-", "-", "-", "-"];
      const times = (["shown", "paint", "free", "longest"] as const).map((what) =>
        spread(all.map((start) => start[what])),
      );
      const shift = median(all.map((start) => start.shift)).toFixed(3);
      return [i === 0 ? name : "", entries, ...times, shift];
    });
  return [
    table([
      ["first visit, until the entries show", "kB", "run"],
      ...files,
      ["total", kB(total), ""],
    ]),
    precache === undefined
      ? "No Service Worker: the app doesn't open offline"
      : `Kept by the Service Worker for opening offline: ${kB(precache)} kB`,
    "",
    table([
      ["opening", "entries", "shown", "largest paint", "free", "longest stop", "shift"],
      ...starts("first visit", "first"),
      ...starts("again", "again"),
      ...starts("offline", "offline"),
    ]),
  ].join("\n");
}

async function measureAll(app: App, port: number): Promise<Measured> {
  const few = await withApp(app, port, app.few, async (opened) => ({
    ...(await downloadsOf(app, opened)),
    few: await openings(app, opened),
  }));
  return { ...few, many: await withApp(app, port, app.many, (opened) => openings(app, opened)) };
}

export const main = (
  args: string[],
  read: ReadApp = readApp,
  measure = measureAll,
): Promise<number> => {
  const names = [
    "prepare",
    "fill",
    "start",
    "firstScreen",
    "entry",
    "signIn",
    "openFilled",
  ] as const;
  return runOnPort(
    {
      usage: USAGE,
      args,
      read: () => read("few", "many", ...names),
      usesBrowser: true,
      slows: true,
    },
    async (app, port) => report(app, await measure(app, port)),
  );
};

// ブラウザやサーバが動いたままでも終わるように、番号を渡して終える
if (import.meta.main) process.exit(await main(process.argv.slice(2)));
