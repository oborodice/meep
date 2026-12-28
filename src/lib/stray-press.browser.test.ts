import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";
import type { Point } from "../test/point";
import { DOUBLE_CLICK_MS, HOLD_MS, ON_PURPOSE_MS, pressAt } from "../test/press-at";
import { focusStandIn } from "../test/stand-in";
import { emulateTouchScreen } from "../test/touch";
import { keepFocus } from "./focus/keep-focus";
import { DOUBLE_PRESS_MS, SAME_PLACE_PX, SERIES_PRESS_MS, ignoreStrayPresses } from "./stray-press";

// 押す所(ボタンを全部重ねて置く所)
const HERE = { x: 100, y: 100 };

let pressed: string[] = [];
let stop: () => void;
beforeEach(() => {
  pressed = [];
  stop = ignoreStrayPresses();
  onTestFinished(stop);
});

// 真ん中が at に来る 80px 四方のボタンを置く。押すと名前を記録する
function button(
  name: string,
  { at = HERE, series, tag = "button" }: { at?: Point; series?: string; tag?: "button" | "a" } = {},
) {
  const element: HTMLElement = document.body.appendChild(document.createElement(tag));
  element.textContent = name;
  element.style.cssText = `position: fixed; left: ${at.x - 40}px; top: ${at.y - 40}px; width: 80px; height: 80px`;
  if (series) element.dataset.pressSeries = series;
  element.addEventListener("click", () => pressed.push(name));
  onTestFinished(() => element.remove());
  return element;
}

// ボタンの中を、いっぱいに広げたアイコンの代わりに替える(押すと、ボタンではなくアイコンに当たる)
function fillWithIcon(element: HTMLElement) {
  const icon = document.createElement("span");
  icon.style.cssText = "display: block; width: 100%; height: 100%";
  element.replaceChildren(icon);
}

// 押すと消えるボタン。押しても選択は移さない(消えたボタンから、選択がページの頭に落ちないように)
function vanishing(name: string, series?: string) {
  const element = button(name, { series });
  element.addEventListener("pointerdown", keepFocus);
  element.addEventListener("click", () => element.remove());
  return element;
}

// 重ねて置き、押すと下の次のボタンが同じ所に出てくるボタン。始めの名前のものが一番上で、最後のものは消えない
function pile(names: string[], series?: string) {
  const last = button(names.at(-1)!, { series });
  last.addEventListener("pointerdown", keepFocus);
  for (const name of names.slice(0, -1).toReversed()) vanishing(name, series);
  return { last };
}

describe("押した物が消えて、別の物が同じ所に出てきたとき", () => {
  it.each([
    ["マウス", false],
    ["指", true],
  ])("続けて2度押した2度目は、なかったことにする(%s)", async (_, touch) => {
    if (touch) await emulateTouchScreen();
    pile(["1", "2"]);
    await pressAt(HERE, [0, DOUBLE_CLICK_MS], { touch });
    expect(pressed).toEqual(["1"]);
  });

  it("選択も、2度目に当たった物に移さない", async () => {
    button("2");
    vanishing("1");
    const focused = focusStandIn();
    await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
    expect(pressed).toEqual(["1"]);
    expect(document.activeElement).toBe(focused);
  });

  it("続けて2度押したとみなす時間が過ぎたら、押せる", async () => {
    pile(["1", "2", "3"]);
    await pressAt(HERE, [0, DOUBLE_PRESS_MS - 10, DOUBLE_PRESS_MS + 10]);
    expect(pressed).toEqual(["1", "2"]);
  });

  it("3度続けて押しても、2度目も3度目もなかったことにする", async () => {
    pile(["1", "2", "3"]);
    await pressAt(HERE, [0, DOUBLE_CLICK_MS, DOUBLE_CLICK_MS * 2]);
    expect(pressed).toEqual(["1"]);
  });

  it("なかったことにした押しからは、数え直さない(押し続けても、いつまでも止めないように)", async () => {
    pile(["1", "2"]);
    const gap = DOUBLE_PRESS_MS * 0.6;
    await pressAt(HERE, [0, gap, gap * 2]);
    expect(pressed).toEqual(["1", "2"]);
  });

  it("キーボードでは、すぐ押せる", async () => {
    const { last } = pile(["1", "2"]);
    await pressAt(HERE, [0]);
    last.focus();
    await userEvent.keyboard("{Enter}");
    expect(pressed).toEqual(["1", "2"]);
  });

  it("2度目を、離さずに外へずらしてやめた後も、キーボードですぐ押せる", async () => {
    const { last } = pile(["1", "2"]);
    await pressAt(HERE, [0]);
    // 外へずらしてから離すと、クリックは出ない
    const touch = { clientX: HERE.x, clientY: HERE.y, bubbles: true };
    last.dispatchEvent(new PointerEvent("pointerdown", touch));
    last.focus();
    await userEvent.keyboard("{Enter}");
    expect(pressed).toEqual(["1", "2"]);
  });

  it("2度目がスクロール等に取られた後も、触れたことを伴わないクリックを受ける", async () => {
    const { last } = pile(["1", "2"]);
    await pressAt(HERE, [0]);
    const touch = { clientX: HERE.x, clientY: HERE.y, bubbles: true };
    last.dispatchEvent(new PointerEvent("pointerdown", touch));
    last.dispatchEvent(new PointerEvent("pointercancel", touch));
    last.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(pressed).toEqual(["1", "2"]);
  });

  it("2度目がチェック欄等に当たっても、ブラウザの動きも起こさない", async () => {
    const box = button("欄").appendChild(document.createElement("input"));
    box.type = "checkbox";
    box.style.cssText = "position: absolute; inset: 0; width: 100%; height: 100%";
    vanishing("1");
    await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
    expect(box.checked).toBe(false);
  });

  it("読み上げソフト等の、触れたことを伴わないクリックは、2度目をなかったことにした後でも受ける", async () => {
    const { last } = pile(["1", "2"]);
    await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
    last.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(pressed).toEqual(["1", "2"]);
  });

  it("触れたことは、2度目でも知らせる(開いた画像を、すぐ払えるように)", async () => {
    const { last } = pile(["1", "2"]);
    let touched = false;
    last.addEventListener("pointerdown", () => (touched = true));
    await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
    expect(touched).toBe(true);
  });

  it.each([
    ["横", 1, 0],
    ["縦", 0, 1],
  ])("2度目が%sに少しずれても止め、離れた所なら押せる", async (_, right, down) => {
    // 押したら消える小さいボタンの下に、ずれても当たる大きいボタンを置く
    const under = button("下");
    under.addEventListener("pointerdown", keepFocus);
    under.style.cssText = "position: fixed; left: 0; top: 0; width: 300px; height: 300px";
    vanishing("1");
    const start = Date.now();
    const shifted = (px: number) => ({ x: HERE.x + px * right, y: HERE.y + px * down });
    await pressAt(HERE, [0], { start });
    await pressAt(shifted(SAME_PLACE_PX - 1), [DOUBLE_CLICK_MS], { start });
    expect(pressed).toEqual(["1"]);
    await pressAt(shifted(SAME_PLACE_PX), [DOUBLE_CLICK_MS * 2], { start });
    expect(pressed).toEqual(["1", "下"]);
  });

  it("時間は、1度目を離してから数える(ゆっくり押しても、続けて2度押したと分かるように)", async () => {
    pile(["1", "2"]);
    const start = Date.now();
    const hold = 200;
    await pressAt(HERE, [0], { start, hold });
    await pressAt(HERE, [hold + DOUBLE_PRESS_MS - 10], { start });
    expect(pressed).toEqual(["1"]);
  });

  it("間にキーボードを使っていれば、すぐ押せる(名前を打って Enter で足し、同じ所に戻ったボタンをまた押す等)", async () => {
    pile(["1", "2"]);
    const start = Date.now();
    await pressAt(HERE, [0], { start });
    await userEvent.keyboard("{Enter}");
    await pressAt(HERE, [DOUBLE_CLICK_MS], { start });
    expect(pressed).toEqual(["1", "2"]);
  });
});

describe("同じ操作のボタンが並ぶとき", () => {
  it.each([0, HOLD_MS])(
    "狙って次々に押せば、押した数だけ通す(押している長さ %dms)",
    async (hold) => {
      pile(["1", "2", "3"], "remove");
      await pressAt(HERE, [0, ON_PURPOSE_MS, ON_PURPOSE_MS * 2], { hold });
      expect(pressed).toEqual(["1", "2", "3"]);
    },
  );

  it("画面が変わったのを見て押せる時間より早い2度目は、なかったことにする", async () => {
    pile(["1", "2", "3"], "remove");
    await pressAt(HERE, [0, SERIES_PRESS_MS - 10, SERIES_PRESS_MS + 10]);
    expect(pressed).toEqual(["1", "2"]);
  });

  it("違う操作のボタンが出てきたときは、短くしない", async () => {
    button("ほか", { series: "other" });
    vanishing("1", "remove");
    await pressAt(HERE, [0, ON_PURPOSE_MS]);
    expect(pressed).toEqual(["1"]);
  });
});

it("押した物が残っていても、開いた画面がその上を覆ったら、2度目はなかったことにする", async () => {
  const opener = button("開く");
  const dialog = document.body.appendChild(document.createElement("dialog"));
  onTestFinished(() => dialog.remove());
  dialog.style.cssText = "position: fixed; inset: 0; width: 100%; height: 100%";
  dialog.addEventListener("click", () => pressed.push("画面"));
  opener.addEventListener("click", () => dialog.showModal());
  await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
  expect(pressed).toEqual(["開く"]);
});

it("空いた所を押して、その中に出てきたボタンは、2度目では押さない", async () => {
  const card = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => card.remove());
  card.style.cssText = "position: fixed; left: 0; top: 0; width: 300px; height: 300px";
  card.addEventListener("click", () => card.append(button("×")), { once: true });
  await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
  expect(card.textContent).toBe("×");
  expect(pressed).toEqual([]);
});

it.each(["button", "a"] as const)(
  "同じ物は、続けて押しても、押した数だけ通す(押すたびに中のアイコンが替わっても。%s)",
  async (tag) => {
    const same = button("同じ", { tag });
    const swapIcon = () => fillWithIcon(same);
    swapIcon();
    same.addEventListener("click", swapIcon);
    await pressAt(HERE, [0, DOUBLE_CLICK_MS, DOUBLE_CLICK_MS * 2]);
    expect(pressed).toEqual(["同じ", "同じ", "同じ"]);
  },
);

// 並んだ同じ操作のボタンでも、1度目は何も押していないため、次々に押したのではない
it.each([
  ["続けて2度押したとき", undefined, DOUBLE_CLICK_MS],
  ["同じ操作のボタンが並び、狙って押す間を空けたとき", "remove", ON_PURPOSE_MS],
])(
  "触れただけで画面が動き、クリックが別の物に届いても、2度目に当たった物は押さない(%s)",
  async (_, series, gap) => {
    // 離すまでの間に、触れた物が上へ動き、その下のボタンが同じ所に来る(選んでいたカードから離れて、並びが詰まる等)
    const card = document.body.appendChild(document.createElement("div"));
    onTestFinished(() => card.remove());
    const under = button("下", { series });
    const text = button("本文", { series });
    card.append(under, text);
    text.addEventListener("pointerdown", (e) => {
      keepFocus(e);
      text.style.top = "-200px";
    });
    await pressAt(HERE, [0, gap]);
    expect(pressed).toEqual([]);
  },
);

it("触れただけで動いてクリックが届かなかった物は、動いた先で、すぐ押し直せる", async () => {
  const card = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => card.remove());
  const target = button("×");
  card.append(button("下"), target);
  // 上へ動き、離したときには、下のボタンが同じ所に来ている
  target.addEventListener("pointerdown", (e) => {
    keepFocus(e);
    target.style.top = `${HERE.y - 90}px`;
  });
  const start = Date.now();
  await pressAt(HERE, [0], { start });
  expect(pressed).toEqual([]);
  await pressAt({ x: HERE.x, y: HERE.y - 30 }, [ON_PURPOSE_MS], { start });
  expect(pressed).toEqual(["×"]);
});

it("同じ物は、押すと動いても、動いた先で続けて押せる", async () => {
  const same = button("同じ");
  same.addEventListener("click", () => (same.style.top = `${HERE.y + 10}px`));
  const start = Date.now();
  await pressAt(HERE, [0], { start });
  await pressAt({ x: HERE.x, y: HERE.y + 20 }, [DOUBLE_CLICK_MS], { start });
  expect(pressed).toEqual(["同じ", "同じ"]);
});

it("名前と結び付いた欄は、続けて押しても、押した数だけ通す(押すとブラウザが出す、欄へのクリックを数えない)", async () => {
  const label = document.body.appendChild(document.createElement("label"));
  onTestFinished(() => label.remove());
  label.style.cssText = "position: fixed; left: 60px; top: 60px; width: 80px; height: 80px";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  let changes = 0;
  checkbox.addEventListener("change", () => changes++);
  label.append("名前", checkbox);
  await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
  expect(changes).toBe(2);
});

it("動いていない隣のボタンは、すぐ押せる(「取り消し」の後の「やり直し」等)", async () => {
  // 縁がくっついて並び、押す所の間は 30px
  for (const [name, x] of [
    ["左", HERE.x - 40],
    ["右", HERE.x + 40],
  ] as const) {
    fillWithIcon(button(name, { at: { x, y: HERE.y } }));
  }
  const start = Date.now();
  await pressAt({ x: HERE.x - 15, y: HERE.y }, [0], { start });
  await pressAt({ x: HERE.x + 15, y: HERE.y }, [DOUBLE_CLICK_MS], { start });
  expect(pressed).toEqual(["左", "右"]);
});

it("押すのをやめて空いた所で離した後は、動いていない隣のボタンを、すぐ押せる", async () => {
  const row = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => row.remove());
  row.style.cssText = "position: fixed; left: 0; top: 0; width: 300px; height: 300px";
  // 2つのボタンの間を、20px 空ける
  row.append(
    button("左", { at: { x: HERE.x - 50, y: HERE.y } }),
    button("右", { at: { x: HERE.x + 50, y: HERE.y } }),
  );
  const start = Date.now();
  await pressAt({ x: HERE.x - 15, y: HERE.y }, [0], { start, releaseAt: HERE });
  expect(pressed).toEqual([]);
  await pressAt({ x: HERE.x + 15, y: HERE.y }, [DOUBLE_CLICK_MS], { start });
  expect(pressed).toEqual(["右"]);
});

it("見張りをやめたら、止めない", async () => {
  stop();
  pile(["1", "2"]);
  await pressAt(HERE, [0, DOUBLE_CLICK_MS]);
  expect(pressed).toEqual(["1", "2"]);
});
