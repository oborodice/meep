// 監査のエージェントが、画面の中で位置の動いた物を知るための道具。よいかどうかは決めない。使い方は ../SKILL.md
import type { Page } from "playwright";
import { inPage } from "./look.ts";

declare global {
  interface Window {
    // 前に呼んでから動いた物(watchShifts が用意する)
    takeShifts: () => string[];
    // 今の画面を描き終えるまで待つ(watchShifts が用意する)
    painted: () => Promise<void>;
  }
}

// 今から、位置の動いた物を覚える。返す関数を呼ぶと、前に呼んでから動いた物を返す。
// 画面を送ったことによる動きと、transform による動きは入らない(Chromium の layout-shift の数え方)
export async function watchShifts(tab: Page): Promise<() => Promise<string[]>> {
  await inPage(
    tab,
    async () => {
      type Shift = PerformanceEntry & {
        hadRecentInput: boolean;
        sources: { node?: Node; previousRect: DOMRect; currentRect: DOMRect }[];
      };
      const shifts: string[] = [];
      const keep = (entries: PerformanceEntry[]) => {
        for (const { hadRecentInput, sources } of entries as Shift[])
          for (const { node, previousRect: from, currentRect: to } of sources) {
            const element = node instanceof Element ? node : node?.parentElement;
            const name = element ? window.look.nameOf(element) : "(gone)";
            const place = ({ x, y, width, height }: DOMRect) => [x, y, width, height].join(" ");
            const cause = hadRecentInput ? "just after input" : "by itself";
            shifts.push(`${name}: ${place(from)} -> ${place(to)}, ${cause}`);
          }
      };
      const observer = new PerformanceObserver((list) => keep(list.getEntries()));
      window.takeShifts = () => {
        // 描き終えても、まだ届いていないことがある
        keep(observer.takeRecords());
        return shifts.splice(0);
      };
      // 2度目の知らせは、1度目に描いた後に来る
      window.painted = () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      // 一度も描いていない物は、動いたことにならない
      await window.painted();
      observer.observe({ type: "layout-shift" });
    },
    undefined,
  );
  return () =>
    tab.evaluate(async () => {
      await window.painted();
      return window.takeShifts();
    });
}
