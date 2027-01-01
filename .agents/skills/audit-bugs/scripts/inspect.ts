// 画面に出ない、画面が残しているものを見るための道具。使い方は ../trying-out.md
import type { Page } from "playwright";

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
