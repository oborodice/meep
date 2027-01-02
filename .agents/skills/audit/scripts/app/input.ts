// 人の手の動きを、本物に近い形で起こすための道具(1文字ずつ打つ・IME での変換・ゆっくり押す・続けて2度押す・
// キーを押し続ける)。使い方は ../../running-the-app.md
import type { Locator, Page } from "playwright";
import { addNameOf } from "../name-of.ts";
import { devtoolsOf } from "./app.ts";

// 欄の終わりに、人のように1文字ずつキーで打つ。gap(ms)は、キーの間。アプリが、打つ手が止まったと見なす長さより
// 短くする。既定は、500 で保存するアプリに合わせて選んだため、もっと短いアプリには渡す。打ち終わっても、欄から離れない
export async function typeAtEnd(field: Locator, text: string, gap = 100): Promise<void> {
  await field.focus();
  await field.evaluate((field: HTMLInputElement | HTMLTextAreaElement) =>
    field.setSelectionRange(field.value.length, field.value.length),
  );
  await field.page().keyboard.type(text, { delay: gap });
}

// IME での変換。下の3つは、フォーカスのある欄に、本物の変換を起こす。ブラウザごとの順番は ../../running-the-app.md
// text を変換中の文字として出す。続けて呼ぶと、変換中の文字が変わる。空なら、変換をやめる
export async function compose(tab: Page, text: string): Promise<void> {
  const devtools = await devtoolsOf(tab);
  const [selectionStart, selectionEnd] = [text.length, text.length];
  await devtools.send("Input.imeSetComposition", { text, selectionStart, selectionEnd });
}

// 変換中の文字を text で確定する
export async function commit(tab: Page, text: string): Promise<void> {
  await (await devtoolsOf(tab)).send("Input.insertText", { text });
}

// IME が使うキーを押す。どのキーでも、keydown の keyCode は 229 になる
export async function imeKey(tab: Page, key: "Enter" | "Escape" | "ArrowDown"): Promise<void> {
  const devtools = await devtoolsOf(tab);
  const event = { key, code: key, windowsVirtualKeyCode: 229 };
  await devtools.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
  await devtools.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
}

// 押したままのキーが繰り返し始めるまでと、その後の間(ms)。端末の設定で変わるため、ありそうなものを選んだ
const REPEAT_DELAY_MS = 500;
const REPEAT_MS = 33;

// キーを押し続け、repeats 回の繰り返しが届いてから離す
export async function holdKey(tab: Page, key: string, repeats = 10): Promise<void> {
  await tab.keyboard.down(key);
  for (let i = 0; i < repeats; i++) {
    await tab.waitForTimeout(i === 0 ? REPEAT_DELAY_MS : REPEAT_MS);
    // 離さずにもう一度押すと、繰り返しになる
    await tab.keyboard.down(key);
  }
  await tab.keyboard.up(key);
}

// 続けて押す・押したままにする長さに決まりはなく、下の2つの既定の長さは、人の指にありそうなものを選んだ。
// ほかの長さでも試せるように、引数で変えられる

// 人のように、少しの間押してから離す(ms)。押したことで画面が動くと、離した所には別の物がある
export async function pressSlowly(target: Locator, ms = 150): Promise<void> {
  await target.hover();
  const { mouse } = target.page();
  await mouse.down();
  await target.page().waitForTimeout(ms);
  await mouse.up();
}

// 画面の同じ所を、gap(ms)あけて2度押す(タッチの端末なら、指で触れる)。
// 2度目が届いたもの(found)と、画面に届いた2度の間(gap。ms)を返す。
// 間は、触れたとき(pointerdown)から次に触れるときまで。渡した長さより、2度目が画面に届くまでの分だけ長い。
// 画面の時計で待つため、時計を止めたタブ(tab.clock.pauseAt)では終わらない。
// click() を2度呼ぶと、動いたボタンを追いかけて押すため、別の物を押す間違いが隠れる
export async function pressTwice(
  target: Locator,
  gap = 100,
): Promise<{ found: string; gap: number }> {
  const tab = target.page();
  // 動き終わり、隠れていないのを待つ(カーソルは、ここでボタンの上に移る)
  await target.hover({ trial: true });
  const element = await target.elementHandle();
  const box = (await element.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const touch = await tab.evaluate(() => navigator.maxTouchPoints > 0);
  const press = async (clickCount: number) => {
    if (touch) return tab.touchscreen.tap(x, y);
    await tab.mouse.down({ clickCount });
    await tab.mouse.up({ clickCount });
  };
  await tab.evaluate(addNameOf);
  // 触れたときと、届いたものを、画面の中で覚える(こちらで計ると、画面とのやりとりにかかる時間も混ざる)。
  // 点の下にあるもの(elementFromPoint)は見ない: 指では、Chromium が、少し横のボタンに届ける
  const touched = await tab.evaluateHandle((element) => {
    const touches: { at: number; found: string }[] = [];
    const note = ({ timeStamp, target }: PointerEvent) => {
      const hit = target as Element;
      const thing = hit.closest("a, button, input, textarea") ?? hit;
      // 名前は、押したことで変わる前に読む
      const found = element.contains(hit) ? "the same" : window.nameOf(thing);
      touches.push({ at: timeStamp, found });
    };
    addEventListener("pointerdown", note, { capture: true });
    return { touches, stop: () => removeEventListener("pointerdown", note, { capture: true }) };
  }, element);
  if (!touch) await tab.mouse.move(x, y);
  await press(1);
  // 残りは、画面の中で待つ
  await touched.evaluate(async ({ touches }, gap) => {
    const left = touches[0].at + gap - performance.now();
    if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
  }, gap);
  await press(2);
  const second = await touched.evaluate(({ touches: [first, second], stop }) => {
    stop();
    return second && { found: second.found, gap: Math.round(second.at - first.at) };
  });
  await touched.dispose();
  if (!second)
    throw new Error("The second press didn't reach the page: an <iframe> may have taken it");
  return second;
}
