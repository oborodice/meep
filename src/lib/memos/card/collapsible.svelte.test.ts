import { beforeEach, describe, expect, it, vi } from "vitest";
import { Collapsible } from "./collapsible.svelte";

// 画面の上で上の列に隠れる高さ(scroll-padding のテストで確かめている)
vi.mock("../../focus/scroll-padding", () => ({ reservedTop: () => 56 }));
// 文字の間の変化の見張りは、見本をページに置くため置き換える(つなぎは collapsible.browser.test.ts、見張り方は text-style.browser.test.ts)
vi.mock("../../text-style", () => ({ onTextStyleChange: () => () => {} }));

// 次の描画の前に動かす処理(requestAnimationFrame)の代わり。nextFrame() で、たまった処理を動かす
let frames: Map<number, () => void>;
let lastFrame: number;

function nextFrame() {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback();
}

// 大きさの見張り(ResizeObserver)の代わり。付けたときに作られる
let observer: { notify: () => void } | undefined;

// 付けたときに作られた見張り。作られていなければ失敗させる
function watching() {
  if (!observer) throw new Error("ResizeObserver is not created");
  return observer;
}

// 1行の高さ(px)。10行を超えたら、折りたたむほど長い
const LINE = 20;

// 入力欄の代わり。幅と、その幅で折り返したときの行数を持つ
function textarea(width: number, lines: number) {
  return {
    clientWidth: width,
    scrollHeight: lines * LINE,
    offsetHeight: 0,
    clientHeight: 0,
    style: {},
  } as unknown as HTMLTextAreaElement;
}

beforeEach(() => {
  vi.stubGlobal("getComputedStyle", () => ({
    lineHeight: `${LINE}px`,
    paddingTop: "0",
    paddingBottom: "0",
    borderTopWidth: "0",
    borderBottomWidth: "0",
  }));
  frames = new Map();
  lastFrame = 0;
  observer = undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    frames.set(++lastFrame, callback);
    return lastFrame;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        observer = { notify: callback };
      }
      observe() {}
      disconnect() {}
    },
  );
});

describe("折りたたむかの判断(collapsed)", () => {
  it("長く、全文を出していないときだけ、折りたたむ", () => {
    const collapsible = new Collapsible(10);
    const input = textarea(300, 10);
    collapsible.attach(input);
    expect(collapsible.collapsed).toBe(false);
    Object.assign(input, { scrollHeight: 11 * LINE });
    collapsible.measure();
    expect(collapsible.collapsed).toBe(true);
    collapsible.expand();
    expect(collapsible.collapsed).toBe(false);
  });
});

describe("切り替え(toggle)", () => {
  // カードの代わり。top は、画面の上の端からカードの上の端まで
  function card(top = 0) {
    return {
      getBoundingClientRect: () => ({ top }),
      scrollIntoView: vi.fn(),
    } as unknown as HTMLElement & { scrollIntoView: ReturnType<typeof vi.fn> };
  }

  it("たたんでいれば全文を出し、全文を出していればたたむ", () => {
    const collapsible = new Collapsible(10);
    collapsible.toggle(card());
    expect(collapsible.expanded).toBe(true);
    collapsible.toggle(card());
    expect(collapsible.expanded).toBe(false);
  });

  it("たたんだら、カードの上の端が上の列の裏(上で隠れる高さより上)に出たときは、カードの頭まで戻す", () => {
    const collapsible = new Collapsible(10);
    collapsible.expand();
    const above = card(55);
    collapsible.collapse(above);
    nextFrame();
    expect(above.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it("たたんでも、カードの上の端が上の列の下に見えていれば、動かさない", () => {
    const collapsible = new Collapsible(10);
    collapsible.expand();
    const inside = card(56);
    collapsible.collapse(inside);
    nextFrame();
    expect(inside.scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("入力欄に付ける(attach)", () => {
  // 入力欄の幅を width にして(折り返しが変わり lines 行になる)、大きさが変わったと知らせる
  function wrapTo(input: HTMLTextAreaElement, width: number, lines: number) {
    Object.assign(input, { clientWidth: width, scrollHeight: lines * LINE });
    watching().notify();
  }

  function attached(input: HTMLTextAreaElement) {
    const collapsible = new Collapsible(10);
    const detach = collapsible.attach(input);
    return { collapsible, detach };
  }

  it("付けた時点で、一度確かめる", () => {
    const { collapsible } = attached(textarea(300, 11));
    expect(collapsible.long).toBe(true);
  });

  // 本文が変わったときは、画面の側から確かめ直す(measure)
  it("幅が同じなら(高さだけが変わった等)、確かめ直さない", () => {
    const input = textarea(300, 5);
    const { collapsible } = attached(input);
    wrapTo(input, 300, 11);
    nextFrame();
    expect(collapsible.long).toBe(false);
  });

  it("幅が変わって確かめ直した後は、その幅のままなら、確かめ直さない", () => {
    const input = textarea(300, 5);
    const { collapsible } = attached(input);
    wrapTo(input, 200, 5);
    nextFrame();
    wrapTo(input, 200, 11);
    nextFrame();
    expect(collapsible.long).toBe(false);
  });

  // 外した後に幅が変わっても確かめ直さないことは、collapsible.browser.test.ts で確かめている
  it("外したら、待っている確かめ直しを取り消す", () => {
    const input = textarea(300, 5);
    const { collapsible, detach } = attached(input);
    wrapTo(input, 200, 11);
    detach();
    nextFrame();
    expect(collapsible.long).toBe(false);
  });
});

describe("測る(measure)", () => {
  it("入力欄を付ける前は、何もしない(画面の側が、付けるより先に測ることがあるため)", () => {
    const collapsible = new Collapsible(10);
    expect(() => collapsible.measure()).not.toThrow();
    expect(collapsible.long).toBe(false);
  });
});
