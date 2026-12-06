// 端末の結合テストで、時計を偽にし、終わりを知らせない処理を待つための補助
import { vi } from "vitest";

// Node.js の setImmediate(偽の時計にしないもの)。
// src/ の型チェックはブラウザ向けで Node.js の型がないため、ここで型を付けて取り出す
const setImmediate = (globalThis as unknown as { setImmediate: (callback: () => void) => void })
  .setImmediate;

// 端末の保存(IndexedDB の代わり)と、送る・受け取る処理が終わるのを待つ。
// 終わったかは確かめず、100回順番を譲り、その間に終わる分を待つ(今のテストでは足りている)
export async function idle(): Promise<void> {
  for (let i = 0; i < 100; i++) await new Promise<void>((resolve) => setImmediate(resolve));
}

// 偽の時計にする。setImmediate だけは本物のままにする(IndexedDB の代わりはこれで動き、偽にすると保存が進まなくなる)。
// Date も偽になり、今の時刻は now から始まり、時計を進めた分だけ進む
export function useFakeClock(now = 0): void {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.setSystemTime(now);
}

// 偽の時計を進め、その間に動いた処理が終わるまで待つ
export async function wait(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await idle();
}
