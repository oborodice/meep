// 画面に出ないもの(サーバにあるもの・画面が残しているもの)を見るための道具。使い方は ../trying-out.md
import type { Page } from "playwright";
import { API_TOKEN, devtoolsOf } from "../../audit/scripts/app/app.ts";

// 外部用の API の返事。path は /api/v1/ より後(memos?category=<ID> 等)
export async function readApi(tab: Page, path = "memos"): Promise<unknown> {
  const response = await tab.request.get(`${new URL(tab.url()).origin}/api/v1/${path}`, {
    headers: { authorization: `Bearer ${API_TOKEN}` },
  });
  if (!response.ok()) throw new Error(`${response.status()} ${await response.text()}`);
  return response.json();
}

// いらなくなったものを片付けさせた後に、画面に残っているイベントの受け取りと要素の数
export async function countLeftovers(tab: Page): Promise<{ listeners: number; nodes: number }> {
  const devtools = await devtoolsOf(tab);
  await devtools.send("Performance.enable");
  await devtools.send("HeapProfiler.collectGarbage");
  const { metrics } = await devtools.send("Performance.getMetrics");
  const valueOf = (name: string) => metrics.find((metric) => metric.name === name)!.value;
  return { listeners: valueOf("JSEventListeners"), nodes: valueOf("Nodes") };
}
