// setTimeout だけを偽の時計にする(テストの終わりに戻す)。
// 打つ道具・待つ道具も時計を使うため、出すまでは本物で動かし、その後に呼ぶ
import { onTestFinished, vi } from "vitest";

export function useFakeTimeouts(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}
