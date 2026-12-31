import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextFrame } from "../../../test/frame";
import { focusStandIn } from "../../../test/stand-in";
import { revealNewNotice } from "./reveal-new-notice";

// 高さ 200px の、下の端から始まるスクロールする囲み。中に、300px の中身と、知らせを入れる読み上げの囲みを積み、その下に空き(BELOW)を付ける
const BELOW = 10;
let scroller: HTMLElement;
let filler: HTMLElement;
let above: HTMLElement;
let below: HTMLElement;
let stop: () => void;

beforeEach(() => {
  scroller = document.createElement("div");
  scroller.style.cssText =
    "position: absolute; top: 30px; width: 200px; max-height: 200px; display: flex; flex-direction: column-reverse; overflow-y: auto";
  const stack = scroller.appendChild(document.createElement("div"));
  stack.style.marginBottom = `${BELOW}px`;
  above = stack.appendChild(document.createElement("div"));
  filler = stack.appendChild(document.createElement("div"));
  filler.style.height = "300px";
  below = stack.appendChild(document.createElement("div"));
  document.body.append(scroller);
  stop = revealNewNotice(scroller);
});

afterEach(() => {
  stop();
  scroller.remove();
});

function add(region: HTMLElement, height: number, isNotice = true): HTMLElement {
  const box = region.appendChild(document.createElement("div"));
  if (isNotice) box.className = "alert";
  box.style.cssText = `display: block; box-sizing: border-box; padding: 0; height: ${height}px`;
  return box;
}

// 囲みの見える範囲の、上の端・下の端からの距離
function gaps(box: HTMLElement) {
  const view = scroller.getBoundingClientRect();
  const { top, bottom } = box.getBoundingClientRect();
  return { top: top - view.top, bottom: view.bottom - bottom };
}

it("見えている所より上に出たら、初めが見える所まで動かす", async () => {
  const box = add(above, 50);
  await nextFrame();
  expect(gaps(box).top).toBe(0);
});

it("見えている所より下に出たら、終わりが見える所まで動かす", async () => {
  scroller.scrollTop = -scroller.scrollHeight;
  const box = add(below, 50);
  await nextFrame();
  expect(gaps(box).bottom).toBe(BELOW);
});

it("続けて出たら、後のものを見せる", async () => {
  add(above, 50);
  const last = add(below, 50);
  scroller.scrollTop = -scroller.scrollHeight;
  await nextFrame();
  expect(gaps(last).bottom).toBe(BELOW);
});

it("囲みより高ければ、終わりを見せる(文の終わりに、押すボタンがあるため)", async () => {
  const box = add(above, 250);
  await nextFrame();
  expect(gaps(box).bottom).toBe(BELOW);
});

it("全体が見えている所に出たら、動かさない", async () => {
  add(below, 100, false);
  const box = add(below, 50);
  scroller.scrollTop = -20;
  below.prepend(box);
  await nextFrame();
  expect(gaps(box).bottom).toBeGreaterThan(0);
  expect(scroller.scrollTop).toBe(-20);
});

it("知らせの枠のないもの(読み上げだけに伝えるもの)では、動かさない", async () => {
  add(above, 50, false);
  await nextFrame();
  expect(scroller.scrollTop).toBe(0);
});

it("枠を残して文だけが替わっても、見える所まで動かす", async () => {
  const box = add(above, 50);
  const text = box.appendChild(document.createTextNode("前の文"));
  await nextFrame();
  scroller.scrollTop = 0;
  text.nodeValue = "次の文";
  await nextFrame();
  expect(gaps(box).top).toBe(0);
});

it("ほかの知らせのボタンを選んでいれば、動かさない(選んでいるボタンを、見えなくしないように)", async () => {
  const button = add(below, 50).appendChild(document.createElement("button"));
  button.focus();
  scroller.scrollTop = 0;
  add(above, 50);
  await nextFrame();
  expect(scroller.scrollTop).toBe(0);
});

it("選んでいるボタンの知らせを、下に出た知らせが押し上げたら、選んでいる方を見せ直す", async () => {
  filler.style.height = "100px";
  const chosen = add(above, 50);
  chosen.appendChild(document.createElement("button")).focus();
  await nextFrame();
  add(below, 150);
  await nextFrame();
  expect(gaps(chosen).top).toBe(0);
});

it("選んでいたボタンの知らせが消えたら、その間に出た知らせを見せる(隠れたままにしないように)", async () => {
  const chosen = add(below, 50);
  const button = chosen.appendChild(document.createElement("button"));
  button.focus();
  scroller.scrollTop = 0;
  await nextFrame();
  const later = add(above, 50);
  await nextFrame();
  expect(gaps(later).top).toBeLessThan(0);
  focusStandIn();
  chosen.remove();
  await nextFrame();
  expect(gaps(later).top).toBe(0);
});

it("ボタンの吹き出しが知らせの中に出入りしても、動かさない", async () => {
  const button = add(above, 50).appendChild(document.createElement("button"));
  await nextFrame();
  scroller.scrollTop = 0;
  button.append(document.createElement("div"));
  await nextFrame();
  expect(scroller.scrollTop).toBe(0);
});

describe("ふだんの同期の知らせ", () => {
  function addSync(region: HTMLElement, role: "status" | "alert") {
    region.role = role;
    const box = add(region, 50);
    box.innerHTML = "<span data-notice-text>オフラインです。</span>";
    return box;
  }

  it("出ても、動かさない(利用者がすることはないため)", async () => {
    addSync(above, "status");
    await nextFrame();
    expect(scroller.scrollTop).toBe(0);
  });

  it("急ぎの同期の知らせなら、動かす", async () => {
    const box = addSync(above, "alert");
    await nextFrame();
    expect(gaps(box).top).toBe(0);
  });

  it("前に出て、収まっていた知らせを押し上げたら、前の知らせを見せ直す", async () => {
    filler.style.height = "120px";
    const result = add(above, 50);
    await nextFrame();
    expect(scroller.scrollTop).toBe(0);
    addSync(below, "status");
    await nextFrame();
    expect(gaps(result).top).toBe(0);
  });

  it("動かして見せた知らせを押し上げたときも、見せ直す", async () => {
    // 中身が増えたときに位置を保つブラウザの働きは、Safari にはない
    scroller.style.setProperty("overflow-anchor", "none");
    const result = add(above, 50);
    await nextFrame();
    expect(scroller.scrollTop).not.toBe(0);
    addSync(below, "status");
    await nextFrame();
    expect(gaps(result).top).toBe(0);
  });

  it("ほかの知らせが消えて位置が戻った後でも、押し上げた知らせを見せ直す(利用者のスクロールと取り違えないように)", async () => {
    filler.style.height = "120px";
    const result = add(above, 50);
    const text = result.appendChild(document.createTextNode("前の結果。"));
    const other = add(below, 100);
    await nextFrame();
    text.nodeValue = "結果。";
    await nextFrame();
    expect(scroller.scrollTop).not.toBe(0);
    other.remove();
    await nextFrame();
    addSync(below, "status");
    await nextFrame();
    expect(gaps(result).top).toBe(0);
  });

  it("利用者がスクロールした後なら、文が替わっても、読んでいる所から動かさない", async () => {
    const box = addSync(above, "status");
    add(below, 50);
    await nextFrame();
    scroller.scrollTop = -scroller.scrollHeight;
    const reading = scroller.scrollTop;
    box.querySelector("span")!.firstChild!.nodeValue = "再送信しています。";
    await nextFrame();
    expect(scroller.scrollTop).toBe(reading);
  });

  it("前に出た知らせがもう消えていれば、動かさない(読んでいる所からずらさないように)", async () => {
    filler.style.height = "600px";
    add(above, 300, false);
    const result = add(above, 50);
    await nextFrame();
    const at = scroller.scrollTop;
    result.remove();
    scroller.scrollTop = at;
    const before = filler.getBoundingClientRect().top;
    addSync(above, "status").style.position = "absolute";
    await nextFrame();
    expect(filler.getBoundingClientRect().top).toBe(before);
  });
});
