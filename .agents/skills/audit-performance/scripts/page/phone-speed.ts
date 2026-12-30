// 画面の CPU を、中くらいのスマホの速さまで遅くする
import type { Page } from "playwright";
import { slowDown } from "../../../audit/scripts/app/failures.ts";

// 配列の写しが、1秒に何回できるか(の10分の1)。Lighthouse の BenchmarkIndex のうち、メモリの片付けを含まない方と同じ
// (https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md)
const benchmark = () => {
  const from = Array.from({ length: 100_000 }, (_, i) => i);
  const to = [...from];
  const start = performance.now();
  let times = 0;
  while (performance.now() - start < 500) {
    for (let i = 0; i < from.length; i++) to[i] = from[i];
    times++;
  }
  return times / 10 / ((performance.now() - start) / 1000);
};
// 中くらいのスマホの速さ。同じ文書が、速い PC(1500〜2000)を4倍遅くして代わりにしているため、その真ん中の4分の1
const PHONE_SPEED = 440;

// この PC の速さが speed のとき、スマホの代わりにするには、CPU を何倍遅くするか。PC ごとの差をならし、遅い PC で遅くしすぎないように決める。
// 測るたびの小さな違いで変わらないよう、整数にする
export const slowdownFor = (speed: number): number => Math.max(1, Math.round(speed / PHONE_SPEED));

// 1回のスクリプトの間は、同じ倍率にする(メモが少ないときと多いときを比べるため)
let slowdown: number | undefined;
// 測らずに、倍率を決めておく(直す前と後を、別の回で比べるため)
export function fixSlowdown(times: number): void {
  slowdown = times;
  console.log(`The page's CPU is slowed ${times} times, as asked`);
}
export async function slowDownToPhone(tab: Page): Promise<void> {
  if (slowdown === undefined) {
    // 初めの1回は、コードを整える時間が入る
    await tab.evaluate(benchmark);
    const speed = await tab.evaluate(benchmark);
    slowdown = slowdownFor(speed);
    console.log(
      `The page's CPU is slowed ${slowdown} times (speed of this computer: ${Math.round(speed)})`,
    );
  }
  await slowDown(tab, slowdown);
}
