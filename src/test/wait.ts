// テストの中で待つ。決まった時間を当てずっぽうに待たず、待つものに合わせて選ぶ
import { SECOND_MS } from "#shared/time";

// 何も起きないことを確かめる前に置く時間(ms)。起きてしまうなら、その処理・描き直し・知らせが届くだけの時間をみる
const QUIET_MS = 100;

// 何も起きないことを確かめる前に、QUIET_MS だけ待つ
export function quietPeriod(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, QUIET_MS));
}

// 要素とその中の動き(CSS の animation・transition)が終わるまで待つ。動いていなければ、すぐ終わる。
// 動きは見た目を変えた時点で始まっている(getAnimations が見た目を計算し直すため、変えた直後に呼んでも拾える)
export async function animationsDone(element: Element): Promise<void> {
  await Promise.all(
    element.getAnimations({ subtree: true }).map((animation) => animation.finished),
  );
}

// 今の処理の後に回した処理(queueMicrotask)が済むまで待つ(カードから離れたときの処理等)
export function queuedDone(): Promise<void> {
  return new Promise((resolve) => queueMicrotask(resolve));
}

// 本物の縮める処理(src/lib/images/resize.ts)の結果を待つ expect.poll・expect.element に渡す上限。
// ページで初めて縮めるときは WebP を作るライブラリ(WebAssembly)を読み込むため、
// ほかのテストと並んで動くと、既定の1秒を超えることがある
export const REAL_RESIZE_WAIT = { timeout: 5 * SECOND_MS };
