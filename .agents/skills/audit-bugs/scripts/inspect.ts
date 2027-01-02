// 画面に出ない、画面が残しているものを見るための道具。使い方は ../trying-out.md
import type { BrowserContext, Page } from "playwright";

// 画面が始めて、まだ終えていないものの数。observed は、見張られている要素(見張るものごとに数える)。
// timers は、待ち時間(ms)ごとの数。分けないと、終わった通信の時間の上限が、止め忘れたものに混ざる
type Started = { urls: number; observed: number; timers: Record<number, number> };

declare global {
  interface Window {
    // watchStarted が、画面の中に置く
    countStarted?: () => Started;
  }
}

// いらなくなったものを片付けさせた後に、画面に残っているイベントの受け取りと要素の数
export async function countLeftovers(tab: Page): Promise<{ listeners: number; nodes: number }> {
  const devtools = await tab.context().newCDPSession(tab);
  try {
    await devtools.send("Performance.enable");
    await devtools.send("HeapProfiler.collectGarbage");
    const { metrics } = await devtools.send("Performance.getMetrics");
    const valueOf = (name: string) => metrics.find((metric) => metric.name === name)!.value;
    return { listeners: valueOf("JSEventListeners"), nodes: valueOf("Nodes") };
  } finally {
    await devtools.detach();
  }
}

// 画面の中で動く(外の値は使えない)
function noteStarted(): void {
  const urls = new Set<string>();
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = (from) => {
    const url = create.call(URL, from);
    urls.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    urls.delete(url);
    revoke.call(URL, url);
  };

  const timers = new Map<unknown, number>();
  const setTimer = window.setTimeout;
  const setRepeat = window.setInterval;
  window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
    const run = (...given: unknown[]) => {
      timers.delete(id);
      if (typeof handler === "function") handler(...given);
    };
    const id = setTimer(typeof handler === "function" ? run : handler, delay, ...args);
    if (typeof handler === "function") timers.set(id, delay ?? 0);
    return id;
  }) as typeof setTimeout;
  window.setInterval = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
    const id = setRepeat(handler, delay, ...args);
    timers.set(id, delay ?? 0);
    return id;
  }) as typeof setInterval;
  // 止める2つは、どちらのタイマーにも効く
  for (const name of ["clearTimeout", "clearInterval"] as const) {
    const clear = window[name];
    window[name] = (id) => {
      timers.delete(id);
      clear(id);
    };
  }

  // 弱く持つ: 数えるために持ち続けると、捨てた要素が残って見える
  let observed: { by: WeakRef<object>; target: WeakRef<Node> }[] = [];
  const forget = (by: object, target?: Node) => {
    observed = observed.filter(
      (one) => one.by.deref() !== by || (target !== undefined && one.target.deref() !== target),
    );
  };
  for (const Observer of [IntersectionObserver, ResizeObserver, MutationObserver]) {
    // 3つの observe は、要素の後に受け取るものが違う。そのまま渡すため、型は同じものとして扱う
    const proto = Observer.prototype as unknown as {
      observe(target: Node, ...rest: unknown[]): void;
      unobserve?(target: Node): void;
      disconnect(): void;
    };
    const { observe, unobserve, disconnect } = proto;
    proto.observe = function (target, ...rest) {
      observe.call(this, target, ...rest);
      // 同じ要素をもう1度見張らせても、1つのまま
      forget(this, target);
      observed.push({ by: new WeakRef(this), target: new WeakRef(target) });
    };
    if (unobserve) {
      proto.unobserve = function (target) {
        unobserve.call(this, target);
        forget(this, target);
      };
    }
    proto.disconnect = function () {
      disconnect.call(this);
      forget(this);
    };
  }

  const timersByDelay = () => {
    const counts: Record<number, number> = {};
    for (const delay of timers.values()) counts[delay] = (counts[delay] ?? 0) + 1;
    return counts;
  };
  window.countStarted = () => ({
    urls: urls.size,
    observed: observed.filter((one) => one.by.deref() && one.target.deref()).length,
    timers: timersByDelay(),
  });
}

// 端末のどのタブでも、次に開くか読み直したときから、始めたものと終えたものを覚える。画面を開く前に呼ぶ
export const watchStarted = (device: BrowserContext) => device.addInitScript(noteStarted);

// いらなくなったものを片付けさせた後に、始めたまま終えていないものの数
export async function countStarted(tab: Page): Promise<Started> {
  await countLeftovers(tab);
  return tab.evaluate(() => {
    if (!window.countStarted) throw new Error("call watchStarted before the page is opened");
    return window.countStarted();
  });
}
