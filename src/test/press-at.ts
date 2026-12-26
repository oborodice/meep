// ブラウザのテストで、画面の決まった所を、時刻を決めて押す(ブラウザの操作の窓口(CDP)で送る、本物の押し)。
// vitest の click は、動いた物を追いかけて押し、押すまでの長さも PC の忙しさで変わるため、続けて2度押す動きを確かめられない
import { chromium } from "./chromium";
import { inWindow, type Point } from "./point";

// 人が押す速さ(ms): ダブルクリックの間・狙って次々に押す間(どちらも、触れてから次に触れるまで)・1度押している長さ
export const DOUBLE_CLICK_MS = 100;
export const ON_PURPOSE_MS = 250;
export const HOLD_MS = 80;

// at を、start からそれぞれ times(ms)後に押す(1度に、触れてから hold(ms)後に離す)。時刻は知らせ(event.timeStamp)に載るだけで、その間は待たない。
// clickCount は、ブラウザが数える、同じ所を続けて押した回数。releaseAt を渡すと、マウスを押したままそこへ動かして離す。touch なら、指で触れる(先に emulateTouchScreen を呼んでおく)
export async function pressAt(
  at: Point,
  times: number[],
  {
    touch = false,
    hold = 0,
    start = Date.now(),
    releaseAt = at,
  }: { touch?: boolean; hold?: number; start?: number; releaseAt?: Point } = {},
): Promise<void> {
  const session = chromium();
  const point = inWindow(at);
  for (const [i, time] of times.entries()) {
    const pressed = (start + time) / 1000;
    const released = pressed + hold / 1000;
    if (touch) {
      const send = (type: string, touchPoints: Point[], timestamp: number) =>
        session.send("Input.dispatchTouchEvent", { type, touchPoints, timestamp });
      await send("touchStart", [point], pressed);
      await send("touchEnd", [], released);
    } else {
      const mouse = { button: "left", clickCount: i + 1 };
      await session.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        timestamp: pressed,
        ...mouse,
        ...point,
      });
      await session.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        timestamp: released,
        ...mouse,
        ...inWindow(releaseAt),
      });
    }
  }
}
