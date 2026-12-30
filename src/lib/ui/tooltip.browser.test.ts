import { expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { chromium, holdMouseDown, moveMouseAway } from "../../test/chromium";
import { pressKeyWhileComposing } from "../../test/ime";
import { focusStandIn } from "../../test/stand-in";
import { centerOf, inWindow } from "../../test/point";
import { pressAt } from "../../test/press-at";
import { emulateTouchScreen, sendTouch } from "../../test/touch";
import { setViewport } from "../../test/viewport";
import { useFakeTimeouts } from "#shared/test/fake-timeouts";
import { tooltip } from "./tooltip";

const button = page.getByRole("button", { name: "「買い物」を削除" });

// 選んでおくボタン(Tab で吹き出しのボタンへ移る元)の後に、吹き出しを付けたボタンを置く。テストの終わりに消す
function show(style = "", onclick = () => {}, text = "削除"): HTMLButtonElement {
  const before = focusStandIn();
  const owner = document.createElement("button");
  owner.setAttribute("aria-label", "「買い物」を削除");
  owner.textContent = "×";
  owner.setAttribute("style", style);
  owner.addEventListener("click", onclick);
  before.after(owner);
  const detach = tooltip(text)(owner);
  onTestFinished(() => {
    if (typeof detach === "function") detach();
    owner.remove();
  });
  return owner;
}

function tipOf(owner: Element): HTMLElement | null {
  return owner.querySelector(":popover-open");
}

it("Tab で選んだら名前を出し、離れたら消す。読み上げには出さず、ボタンの名前は変えない", async () => {
  const owner = show();
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)?.textContent).toBe("削除");
  const tip = tipOf(owner);
  expect(tip).toHaveAttribute("aria-hidden", "true");
  await expect.element(button).toHaveAccessibleName("「買い物」を削除");
  await userEvent.tab({ shift: true });
  expect(tipOf(owner)).toBeNull();
});

it("マウスで押して選んだときは出さない(押している間も。押したら、乗せたままでも消す)", async () => {
  const owner = show("width: 100px; height: 40px");
  useFakeTimeouts();
  await holdMouseDown(owner);
  expect(document.activeElement).toBe(owner);
  // 乗せて出すまで(0.5秒)より前に見る
  vi.advanceTimersByTime(200);
  expect(tipOf(owner)).toBeNull();
  await userEvent.click(button);
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)).toBeNull();
});

it("マウスを乗せたら少し後に出し、吹き出しの上へ移っても出したまま、外へ出たら消す", async () => {
  const owner = show();
  await userEvent.hover(button);
  expect(tipOf(owner)).toBeNull();
  await expect.poll(() => tipOf(owner)?.textContent).toBe("削除");
  await userEvent.hover(page.elementLocator(tipOf(owner)!));
  expect(tipOf(owner)).not.toBeNull();
  await moveMouseAway();
  await expect.poll(() => tipOf(owner)).toBeNull();
});

// (120, 120) に置いたマウスの下に、ボタンを置く
const UNDER_MOUSE = "position: fixed; left: 100px; top: 100px; width: 40px; height: 40px";

// 止まったままのマウスの下へ、ボタンの方を持ってくる(名前の入力欄が閉じて、元のボタンが戻ったときのように)。乗った知らせが来るまで待つ
async function comeUnderMouse(owner: HTMLElement) {
  const entered = new Promise((resolve) =>
    owner.addEventListener("pointerenter", resolve, { once: true }),
  );
  await moveMouseTo(300, 300);
  await moveMouseTo(120, 120);
  owner.style.cssText = UNDER_MOUSE;
  await entered;
}

async function moveMouseTo(x: number, y: number) {
  await chromium().send("Input.dispatchMouseEvent", { type: "mouseMoved", ...inWindow({ x, y }) });
}

it("止まったままのマウスの下にボタンの方が来ても、出さない(下の隣の行等を隠さないように)。そこでマウスを動かしたら出す。離れた後にまた来ても、同じ", async () => {
  const owner = show();
  useFakeTimeouts();
  // 横にも縦にも動かしてみる
  for (const [x, y] of [
    [122, 120],
    [120, 122],
  ]) {
    await comeUnderMouse(owner);
    // Safari は、スクロールでボタンが来ると、同じ場所のままの pointermove も送る
    await moveMouseTo(120, 120);
    vi.advanceTimersByTime(700);
    expect(tipOf(owner)).toBeNull();
    await moveMouseTo(x, y);
    vi.advanceTimersByTime(700);
    expect(tipOf(owner)?.textContent).toBe("削除");
    await moveMouseAway();
    expect(tipOf(owner)).toBeNull();
    owner.style.cssText = "";
  }
});

it("マウスの下に来たボタンを、動かさずに押したら、その後に動かしても、離れて乗せ直すまで出さない", async () => {
  const owner = show();
  useFakeTimeouts();
  await comeUnderMouse(owner);
  await pressAt({ x: 120, y: 120 }, [0]);
  expect(document.activeElement).toBe(owner);
  await moveMouseTo(122, 120);
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)).toBeNull();
  await moveMouseAway();
  await moveMouseTo(120, 120);
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)?.textContent).toBe("削除");
});

it("マウスで横切っただけでは(ボタンの上で何度動いても)、離れた後も出さない", async () => {
  const owner = show(UNDER_MOUSE);
  useFakeTimeouts();
  for (const x of [110, 120, 130]) await moveMouseTo(x, 120);
  await moveMouseAway();
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)).toBeNull();
});

it("押すと付け直されるボタン(名前が変わるもの)でも、押した後にマウスを動かしただけでは出さない", async () => {
  const owner = show(UNDER_MOUSE);
  useFakeTimeouts();
  await moveMouseTo(120, 120);
  // 前の吹き出しは外さない(押して消したままになる)。付け直した方が出さないことを見る
  await pressAt({ x: 120, y: 120 }, [0]);
  const detach = tooltip("元に戻す")(owner);
  onTestFinished(() => {
    if (typeof detach === "function") detach();
  });
  await moveMouseTo(122, 120);
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)).toBeNull();
});

it("ページの外へ出たマウスが、前と同じ場所に戻ってきても出す", async () => {
  const owner = show(UNDER_MOUSE);
  useFakeTimeouts();
  for (const _ of ["初めて", "戻ってきたとき"]) {
    await moveMouseTo(120, 120);
    vi.advanceTimersByTime(700);
    expect(tipOf(owner)?.textContent).toBe("削除");
    await moveMouseAway();
    expect(tipOf(owner)).toBeNull();
  }
});

it.each([
  ["そのボタンの上で", { x: 110, y: 110 }],
  ["ほかの所で", { x: 300, y: 300 }],
])(
  "止まったままのマウスの下にボタンが来た後、指を%s動かしても、マウスが動いたことにしない",
  async (_, { x, y }) => {
    await emulateTouchScreen();
    const owner = show();
    useFakeTimeouts();
    await comeUnderMouse(owner);
    await sendTouch("touchStart", { x, y });
    await sendTouch("touchMove", { x: x + 3, y });
    vi.advanceTimersByTime(700);
    expect(tipOf(owner)).toBeNull();
    await sendTouch("touchEnd");
    // Safari が送る、同じ場所のままの pointermove
    await moveMouseTo(120, 120);
    vi.advanceTimersByTime(700);
    expect(tipOf(owner)).toBeNull();
  },
);

it("吹き出しを押しても、ボタンを押したことにしない", async () => {
  const onclick = vi.fn();
  const owner = show("", onclick);
  await userEvent.hover(button);
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  await userEvent.click(page.elementLocator(tipOf(owner)!.firstElementChild!));
  expect(onclick).not.toHaveBeenCalled();
});

it("吹き出しを押しても、選んでいる所は動かさない", async () => {
  const owner = show();
  const selected = document.activeElement;
  await userEvent.hover(button);
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  await holdMouseDown(tipOf(owner)!);
  expect(document.activeElement).toBe(selected);
});

it("ボタンと吹き出しの間も、吹き出しで覆う(マウスで移る途中で、下の物に乗って消えないように)", async () => {
  const owner = show();
  await userEvent.hover(button);
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const { left, width, top } = tipOf(owner)!.firstElementChild!.getBoundingClientRect();
  const between = (owner.getBoundingClientRect().bottom + top) / 2;
  expect(document.elementFromPoint(left + width / 2, between)).toBe(tipOf(owner));
});

it("文字の太さ・色は、ボタンに合わせず、ページの文字と同じにする", async () => {
  const owner = show("font-weight: 700; color: rgb(1, 2, 3)");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const { fontWeight, color } = getComputedStyle(tipOf(owner)!.firstElementChild!);
  const body = getComputedStyle(document.body);
  expect(fontWeight).toBe(body.fontWeight);
  expect(color).toBe(body.color);
});

it("Esc で消し、選んでいる所は動かさない。Esc はほかへ渡さない。離れて選び直したら、また出す", async () => {
  const owner = show();
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const onkeydown = vi.fn((e: KeyboardEvent) => e.defaultPrevented);
  addEventListener("keydown", onkeydown);
  onTestFinished(() => removeEventListener("keydown", onkeydown));
  await userEvent.keyboard("{Escape}");
  expect(tipOf(owner)).toBeNull();
  expect(document.activeElement).toBe(owner);
  expect(onkeydown).toHaveReturnedWith(true);
  await userEvent.tab({ shift: true });
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)?.textContent).toBe("削除");
});

it("マウスを乗せて出したものも Esc で消せる", async () => {
  const owner = show();
  await userEvent.hover(button);
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  await userEvent.keyboard("{Escape}");
  expect(tipOf(owner)).toBeNull();
});

it("指で押したときは出さない(長く押している間も、押したまま少し動いても)", async () => {
  await emulateTouchScreen();
  const owner = show();
  useFakeTimeouts();
  const { x, y } = centerOf(owner);
  await sendTouch("touchStart", { x, y });
  await sendTouch("touchMove", { x: x + 2, y });
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)).toBeNull();
  await sendTouch("touchEnd");
  vi.advanceTimersByTime(700);
  expect(tipOf(owner)).toBeNull();
});

it("出してもボタン・ページの形は変えない", async () => {
  const owner = show();
  const before = owner.getBoundingClientRect().toJSON();
  const width = document.documentElement.scrollWidth;
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  expect(owner.getBoundingClientRect().toJSON()).toEqual(before);
  expect(document.documentElement.scrollWidth).toBe(width);
});

it("画面の端でなければ、ボタンの下の真ん中に出す", async () => {
  const owner = show("position: fixed; left: 200px; top: 200px; width: 20px");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!.getBoundingClientRect();
  const box = owner.getBoundingClientRect();
  expect(tip.left + tip.width / 2).toBeCloseTo(box.left + box.width / 2, 0);
  expect(tip.top).toBeGreaterThanOrEqual(box.bottom);
});

it("下にも上にも入らなければ、下に出す", async () => {
  await setViewport({ width: 320, height: 60 });
  const owner = show("position: fixed; left: 100px; top: 0; height: 50px");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!.getBoundingClientRect();
  expect(tip.top).toBeGreaterThanOrEqual(owner.getBoundingClientRect().bottom);
});

it("狭い画面の右下の端でも、画面からはみ出さない(上に出し、左へずらす)", async () => {
  await setViewport({ width: 320, height: 600 });
  const owner = show("position: fixed; right: 0; bottom: 0");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!.getBoundingClientRect();
  expect(tip.right).toBeLessThanOrEqual(320);
  expect(tip.bottom).toBeLessThanOrEqual(owner.getBoundingClientRect().top);
  expect(tip.left).toBeGreaterThanOrEqual(0);
});

it("名前が長くても、画面の幅に収まるよう折り返し、両端に余白を残す", async () => {
  await setViewport({ width: 320, height: 600 });
  const owner = show("", () => {}, "とても長い名前".repeat(20));
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!.getBoundingClientRect();
  expect(tip.left).toBeGreaterThanOrEqual(8);
  expect(tip.right).toBeLessThanOrEqual(320 - 8);
});

it("左上の端では、ボタンの下に、画面の中に出す", async () => {
  const owner = show("position: fixed; left: 0; top: 0");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!.getBoundingClientRect();
  expect(tip.left).toBeGreaterThanOrEqual(0);
  expect(tip.top).toBeGreaterThanOrEqual(owner.getBoundingClientRect().bottom);
});

it("外側の枠(overflow)で切れない", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  box.style.cssText = "overflow: hidden; width: 40px; height: 40px";
  onTestFinished(() => box.remove());
  const owner = show();
  box.append(owner);
  await userEvent.hover(button);
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!;
  const { left, top, width, height } = tip.getBoundingClientRect();
  expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(tip);
});

it("重ねて出す画面(dialog)の中では、Esc で吹き出しを消し、画面も閉じる(閉じるのに2回押さなくてよいように)", async () => {
  const dialog = document.body.appendChild(document.createElement("dialog"));
  onTestFinished(() => dialog.remove());
  // 閉じたら、開く前に選んでいた所(ページに置いたボタン)に戻る。開いたら、中の最初のボタンを選ぶ
  const owner = show();
  dialog.append(document.createElement("button"), owner);
  dialog.showModal();
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  await userEvent.keyboard("{Escape}");
  expect(dialog.open).toBe(false);
  expect(tipOf(owner)).toBeNull();
});

it("キーボードで選んで出しただけのときは、吹き出しの下を押せる(下の隣のボタン等を隠さないように)", async () => {
  const owner = show();
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const tip = tipOf(owner)!.firstElementChild!;
  const { left, top, width, height } = tip.getBoundingClientRect();
  expect(owner.contains(document.elementFromPoint(left + width / 2, top + height / 2))).toBe(false);
});

it("名前を渡さなければ、ボタンの読み上げの名前を出す(出すときに読むため、変わった名前も出す)", async () => {
  const before = focusStandIn();
  const owner = document.createElement("button");
  owner.setAttribute("aria-label", "閉じる");
  before.after(owner);
  const detach = tooltip()(owner);
  onTestFinished(() => {
    if (typeof detach === "function") detach();
    owner.remove();
  });
  owner.setAttribute("aria-label", "画像3を削除");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)?.textContent).toBe("画像3を削除");
});

it("変換中の Esc(変換をやめる)では、吹き出しを消さず、Esc も止めない", async () => {
  const owner = show();
  const input = document.body.appendChild(document.createElement("textarea"));
  onTestFinished(() => input.remove());
  await userEvent.hover(button);
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  input.focus();
  const prevented: boolean[] = [];
  const onkeydown = (e: KeyboardEvent) => {
    if (e.key === "Escape") prevented.push(e.defaultPrevented);
  };
  addEventListener("keydown", onkeydown);
  onTestFinished(() => removeEventListener("keydown", onkeydown));
  await pressKeyWhileComposing("か", "Escape");
  expect(prevented).toEqual([false]);
  expect(tipOf(owner)).not.toBeNull();
});

it("スクロールしても、ボタンに付いて動く", async () => {
  const box = document.body.appendChild(document.createElement("div"));
  box.style.cssText = "overflow: auto; height: 200px";
  onTestFinished(() => box.remove());
  const owner = show("margin-top: 100px; margin-bottom: 400px");
  const before = owner.previousElementSibling as HTMLElement;
  box.append(before, owner);
  // 移すと選択が外れるため、選び直す
  before.focus();
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  const gap = () =>
    tipOf(owner)!.getBoundingClientRect().top - owner.getBoundingClientRect().bottom;
  expect(gap()).toBe(0);
  const top = owner.getBoundingClientRect().top;
  box.scrollTop = 50;
  await expect.poll(() => owner.getBoundingClientRect().top).toBe(top - 50);
  await expect.poll(gap).toBe(0);
});

it("画面の大きさが変わっても、ボタンに付いて動く", async () => {
  const owner = show("position: fixed; right: 0; top: 0");
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  await setViewport({ width: 320, height: 600 });
  await expect
    .poll(() => tipOf(owner)!.firstElementChild!.getBoundingClientRect().right)
    .toBeLessThanOrEqual(320);
});

it("消したら、スクロール・画面の大きさの知らせを受けるのをやめる", async () => {
  const added = vi.spyOn(window, "addEventListener");
  onTestFinished(() => added.mockRestore());
  const owner = show();
  await userEvent.tab();
  await expect.poll(() => tipOf(owner)).not.toBeNull();
  // 受けるのをやめるのは、付けたときに渡した signal を止めて行う
  const signals = () =>
    added.mock.calls
      .filter(([type]) => type === "scroll" || type === "resize")
      .map(([, , options]) => (options as AddEventListenerOptions).signal!);
  expect(signals()).toHaveLength(2);
  expect(signals().map((signal) => signal.aborted)).toEqual([false, false]);
  await userEvent.tab({ shift: true });
  expect(tipOf(owner)).toBeNull();
  expect(signals().map((signal) => signal.aborted)).toEqual([true, true]);
});
