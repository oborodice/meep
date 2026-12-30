import { describe, expect, it, onTestFinished } from "vitest";
import { chromium } from "../../test/chromium";
import { centerOf, inWindow } from "../../test/point";
import { pressAt } from "../../test/press-at";
import { emulateTouchScreen } from "../../test/touch";
import { quietPeriod } from "../../test/wait";
import { afterPress } from "./after-press";

// 選んでいる入力欄と、その下のボタンを置く。入力欄から離れたら片付けを頼み、起きたことを順に記録する
function place() {
  const log: string[] = [];
  const input = document.createElement("input");
  const button = document.createElement("button");
  button.textContent = "押す";
  button.style.cssText = "display: block; width: 200px; height: 100px";
  document.body.append(input, button);
  onTestFinished(() => {
    input.remove();
    button.remove();
  });
  input.addEventListener("blur", () => {
    log.push("離れた");
    afterPress(() => log.push("片付けた"));
  });
  button.addEventListener("click", () => log.push("押した"));
  input.focus();
  return { log, input, button };
}

// マウスを押したままにする。離すのはテストの終わり(離した知らせで、待たせたものも残らない)
async function holdDown(button: HTMLElement) {
  const session = chromium();
  const mouse = { button: "left", clickCount: 1, ...inWindow(centerOf(button)) };
  await session.send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
  onTestFinished(async () => {
    await session.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
  });
}

it("押さずに離れたら(キー・コード)、すぐに片付ける", () => {
  const { log, button } = place();
  button.focus();
  expect(log).toEqual(["離れた", "片付けた"]);
});

it("押している間は片付けない", async () => {
  const { log, button } = place();
  await holdDown(button);
  await quietPeriod();
  expect(log).toEqual(["離れた"]);
});

it.each([
  ["マウス", false],
  ["指", true],
])("%sで押し終えたら、押した部品の処理より先に片付ける", async (_, touch) => {
  if (touch) await emulateTouchScreen();
  const { log, button } = place();
  await pressAt(centerOf(button), [0], { touch });
  await expect.poll(() => log).toEqual(["離れた", "片付けた", "押した"]);
});

it("離した後にクリックが来なくても(ほかの所で離した等)、片付ける", async () => {
  const { log, button } = place();
  await holdDown(button);
  window.dispatchEvent(new MouseEvent("mouseup"));
  // クリックは、この後すぐに来ることがあるため、まだ待つ
  expect(log).toEqual(["離れた"]);
  await expect.poll(() => log).toEqual(["離れた", "片付けた"]);
});

it("押し終えた後に、押さずに離れたら、すぐに片付ける", async () => {
  const { log, input, button } = place();
  await pressAt(centerOf(button), [0]);
  await expect.poll(() => log).toContain("押した");
  log.length = 0;
  input.focus();
  button.focus();
  expect(log).toEqual(["離れた", "片付けた"]);
});

it("離してすぐ、待ち終わる前に次を押したら(端末が忙しいとき)、次を押し終えるまで片付けない", async () => {
  const { log, button } = place();
  window.dispatchEvent(new MouseEvent("mouseup"));
  window.dispatchEvent(new MouseEvent("mousedown"));
  button.focus();
  await quietPeriod();
  expect(log).toEqual(["離れた"]);
  window.dispatchEvent(new MouseEvent("click"));
  expect(log).toEqual(["離れた", "片付けた"]);
});

it("押す前から押さえているキーの繰り返しが届いても(Ctrl を押しながらのクリック等)、押し終えるまで片付けない", async () => {
  const { log, button } = place();
  await holdDown(button);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", repeat: true }));
  expect(log).toEqual(["離れた"]);
});

describe("離した知らせが来ない終わり方でも、待たせたままにしない", () => {
  it.each([
    ["ほかの操作に取られた", new PointerEvent("pointercancel")],
    ["リンクを引きずり始めた", new DragEvent("dragstart")],
    ["右クリックのメニューが開いた", new MouseEvent("contextmenu")],
    ["押したままキーを使った", new KeyboardEvent("keydown")],
    ["画面を閉じた", new PageTransitionEvent("pagehide")],
  ])("%s", async (_, event) => {
    const { log, button } = place();
    await holdDown(button);
    expect(log).toEqual(["離れた"]);
    window.dispatchEvent(event);
    expect(log).toEqual(["離れた", "片付けた"]);
  });
});
