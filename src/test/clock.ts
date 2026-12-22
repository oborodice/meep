// 端末の結合テストで、時計を偽にし、終わりを知らせない処理を待つための補助
import { onTestFinished, vi } from "vitest";

// Node.js の setImmediate(偽の時計にしないもの)。
// src/ の型チェックはブラウザ向けで Node.js の型がないため、ここで型を付けて取り出す
type SetImmediate = (callback: (...args: unknown[]) => void, ...args: unknown[]) => unknown;
const node = globalThis as unknown as { setImmediate: SetImmediate };
// 包む前の本物。idle が譲るときはこちらを使う(数えないため)
const setImmediate = node.setImmediate;

// 端末の保存(IndexedDB の代わり。fake-indexeddb)は、処理を積むたびに setImmediate を呼ぶ(呼ぶときに探す)。
// 包んで、積んだまままだ動いていない数を数える(idle が、残りがなくなるまで待つため)
let pending = 0;
node.setImmediate = (callback, ...args) => {
  pending++;
  return setImmediate(() => {
    pending--;
    callback(...args);
  });
};

// これだけ順番を譲っても終わらなければ、終わらない処理(繰り返し積み続ける等)とみなして失敗にする
const MAX_TURNS = 10_000;

// 端末の保存と、送る・受け取る処理が終わるのを待つ。
// 順番を譲り(その間に、すぐ終わる処理(Promise)は全て動く)、積んだ処理が残っていなければ終わる
export async function idle(): Promise<void> {
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    if (pending === 0) return;
  }
  throw new Error(`Device storage work still pending after ${MAX_TURNS} turns`);
}

// 偽の時計にする。setImmediate だけは本物のままにする(IndexedDB の代わりはこれで動き、偽にすると保存が進まなくなる)。
// Date も偽になり、今の時刻は now から始まり、時計を進めた分だけ進む。テストの終わりに本物に戻す
export function useFakeClock(now = 0): void {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  vi.setSystemTime(now);
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

// 偽の時計を進め、その間に動いた処理が終わるまで待つ
export async function advanceClock(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await idle();
}
