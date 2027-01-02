// 隠れたタブで、アプリが何を続けるかを見る。Playwright の開くタブは、どれも隠れないため、画面に、隠れたと伝える。
// ブラウザが隠れたタブにすること(動きを止める・タイマーを遅らせる)は起きない。使い方は ../../trying-out.md
import type { BrowserContext, Page, Request } from "playwright";

declare global {
  interface Window {
    // watchActivity が、画面の中で覚える、動いたタイマー
    timersRun?: string[];
  }
}

// 隠れた・また見えるようになったと、画面に伝える
export const setVisibility = (tab: Page, state: DocumentVisibilityState): Promise<void> =>
  tab.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    Object.defineProperty(document, "hidden", { value: state === "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  }, state);

// requests: 送ったもの(「GET http://…」)と、その回数。timers: 動いたタイマーと待ち時間(「setInterval 5000」)と、その回数
export type Activity = { requests: Record<string, number>; timers: Record<string, number> };

function countEach(all: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const one of all) counts[one] = (counts[one] ?? 0) + 1;
  return counts;
}

// 画面の中で動く(外の値は使えない)
function noteTimers(): void {
  const run: string[] = (window.timersRun = []);
  for (const name of ["setTimeout", "setInterval"] as const) {
    const real: (handler: TimerHandler, delay?: number, ...args: unknown[]) => number =
      window[name];
    const noting = (handler: TimerHandler, delay = 0, ...args: unknown[]) => {
      if (typeof handler !== "function") return real(handler, delay, ...args);
      const note = (...given: unknown[]) => {
        run.push(`${name} ${delay}`);
        handler(...given);
      };
      return real(note, delay, ...args);
    };
    // 本物と同じものを受け取り、同じものを返す。型は、2つの名前のどちらにもなるため、両方に合うと言う
    window[name] = noting as typeof setTimeout & typeof setInterval;
  }
}

// 端末のどのタブでも、次に開くか読み直したときから、タイマーを覚える。画面を開く前に呼ぶ。
// 返す関数は、ms の間待ち、その間に、端末の全てのタブがしたことを答える
export async function watchActivity(
  device: BrowserContext,
): Promise<(ms: number) => Promise<Activity>> {
  await device.addInitScript(noteTimers);
  const timersOf = async (tab: Page) => {
    const timers = await tab.evaluate(() => window.timersRun?.splice(0));
    // 動かなかったのと取り違えないように
    if (!timers) throw new Error(`Call watchActivity before you open ${tab.url()}`);
    return timers;
  };
  const takeTimers = async () => (await Promise.all(device.pages().map(timersOf))).flat();
  return async (ms) => {
    const requests: string[] = [];
    const note = (request: Request) => void requests.push(`${request.method()} ${request.url()}`);
    await takeTimers();
    device.on("request", note);
    await new Promise((resolve) => setTimeout(resolve, ms));
    device.off("request", note);
    return { requests: countEach(requests), timers: countEach(await takeTimers()) };
  };
}
