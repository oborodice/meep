// 画面での1つの操作に、どれだけかかるかを測る。時間は PC で変わるため、時間と一緒に、変わらない数(並べ直しの回数・要素の数)も返す
import type { BrowserContext, Page } from "playwright";
import { devtoolsOf } from "../../audit/scripts/app.ts";

declare global {
  interface Window {
    // observe が、画面の中で集めるもの(時刻は、読み込みを始めてからのミリ秒)
    seen?: { waits: number[]; longTasks: PerformanceEntry[]; largestPaint: number; shift: number };
  }
}

// 端末のどのタブでも、次に開くか読み直したときから、かかった時間を集める。costOf と startOf の前に呼ぶ
export async function observe(device: BrowserContext): Promise<void> {
  await device.addInitScript(() => {
    const seen: NonNullable<Window["seen"]> = {
      waits: [],
      longTasks: [],
      largestPaint: 0,
      shift: 0,
    };
    window.seen = seen;
    const watch = (type: string, take: (entry: PerformanceEntry) => void, options = {}) =>
      new PerformanceObserver((list) => list.getEntries().forEach(take)).observe({
        type,
        buffered: true,
        ...options,
      });
    // 押してから、その結果が描かれるまで(INP のもとになる値)。16ミリ秒より短いものは、ブラウザが教えない
    watch("event", ({ duration }) => seen.waits.push(duration), { durationThreshold: 16 });
    watch("longtask", (entry) => seen.longTasks.push(entry));
    watch("largest-contentful-paint", ({ startTime }) => (seen.largestPaint = startTime));
    watch("layout-shift", (entry) => {
      const { hadRecentInput, value } = entry as PerformanceEntry & {
        hadRecentInput: boolean;
        value: number;
      };
      if (!hadRecentInput) seen.shift += value;
    });
  });
}

// 見に行く間隔と、その間の処理がこれより短ければ、手が空いたとみなす長さ(ミリ秒)。見に行くこと自体の処理が入るため、0にはしない
const LOOK_EVERY_MS = 200;
const QUIET_MS = 40;

const METRICS = ["TaskDuration", "LayoutCount", "Nodes", "JSHeapUsedSize"] as const;
type Metrics = Record<(typeof METRICS)[number], number>;

async function metricsOf(tab: Page): Promise<Metrics> {
  const devtools = await devtoolsOf(tab);
  await devtools.send("Performance.enable");
  const { metrics } = await devtools.send("Performance.getMetrics");
  const byName = new Map(metrics.map(({ name, value }) => [name, value]));
  return Object.fromEntries(METRICS.map((name) => [name, byName.get(name) ?? 0])) as Metrics;
}

// 画面の処理が一段落するまで待つ
export async function untilQuiet(tab: Page): Promise<void> {
  for (let before = (await metricsOf(tab)).TaskDuration; ;) {
    await tab.waitForTimeout(LOOK_EVERY_MS);
    const now = (await metricsOf(tab)).TaskDuration;
    if ((now - before) * 1000 < QUIET_MS) return;
    before = now;
  }
}

// 時間はミリ秒。wait: 押してから描かれるまでの、一番長いもの(押さない操作では0)。longest: 続けて画面が止まった、一番長い間
// (50ミリ秒より短ければ0)。busy: 処理の合計。layouts: 並べ直しの回数。elements: 増えた要素の数
export type Cost = {
  wait: number;
  longest: number;
  busy: number;
  layouts: number;
  elements: number;
};

const elementsIn = (tab: Page) => tab.evaluate(() => document.querySelectorAll("*").length);
const longestOf = (tasks: { duration: number }[]) =>
  Math.max(0, ...tasks.map(({ duration }) => duration));

// act の始めから、その後の処理が一段落するまで
export async function costOf(tab: Page, act: () => Promise<unknown>): Promise<Cost> {
  await untilQuiet(tab);
  const elements = await elementsIn(tab);
  await tab.evaluate(() => {
    window.seen!.waits = [];
    window.seen!.longTasks = [];
  });
  const before = await metricsOf(tab);
  await act();
  await untilQuiet(tab);
  const after = await metricsOf(tab);
  const seen = await tab.evaluate(() => ({
    waits: window.seen!.waits,
    longTasks: window.seen!.longTasks.map(({ duration }) => ({ duration })),
  }));
  return {
    wait: Math.max(0, ...seen.waits),
    longest: longestOf(seen.longTasks),
    busy: (after.TaskDuration - before.TaskDuration) * 1000,
    layouts: after.LayoutCount - before.LayoutCount,
    elements: (await elementsIn(tab)) - elements,
  };
}

// 開いてからの時間はミリ秒。shown: selector が出るまで。paint: 一番大きなものが描かれるまで(LCP)。free: 最後に画面が止まり終わるまで。
// shift: 並びがずれた量の合計(CLS は、続けて起きたずれの組のうち一番大きいもので、これより大きくはならない)
export type Start = { shown: number; paint: number; free: number; longest: number; shift: number };

// open で開いた(読み直した)画面に、selector が出て、処理が一段落するまで
export async function startOf(
  tab: Page,
  open: () => Promise<unknown>,
  selector: string,
): Promise<Start> {
  await open();
  const shown = await tab.waitForFunction((selector) => {
    return document.querySelector(selector) ? performance.now() : 0;
  }, selector);
  const at = (await shown.jsonValue()) as number;
  await untilQuiet(tab);
  const seen = await tab.evaluate(() => {
    const { longTasks, largestPaint, shift } = window.seen!;
    const tasks = longTasks.map(({ startTime, duration }) => ({ startTime, duration }));
    return { tasks, largestPaint, shift };
  });
  return {
    shown: at,
    paint: seen.largestPaint,
    free: Math.max(at, ...seen.tasks.map(({ startTime, duration }) => startTime + duration)),
    longest: longestOf(seen.tasks),
    shift: seen.shift,
  };
}

export type Memory = { megabytes: number; nodes: number };

// 使い終えたものを片付けさせた後に、残っているもの
export async function memoryOf(tab: Page): Promise<Memory> {
  await (await devtoolsOf(tab)).send("HeapProfiler.collectGarbage");
  const { JSHeapUsedSize, Nodes } = await metricsOf(tab);
  return { megabytes: JSHeapUsedSize / 1_000_000, nodes: Nodes };
}
