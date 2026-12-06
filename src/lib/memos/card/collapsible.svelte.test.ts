import { beforeEach, describe, expect, it, vi } from "vitest";
import { Collapsible } from "./collapsible.svelte";

// 次の描画の前に動かす処理(requestAnimationFrame)の代わり。nextFrame() で、たまった処理を動かす
let frames: Map<number, () => void>;
let lastFrame: number;

function nextFrame() {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback();
}

// 大きさの見張り(ResizeObserver)の代わり。付けたときに作られる
let observer: { notify: () => void; disconnect: ReturnType<typeof vi.fn> } | undefined;

// 付けたときに作られた見張り。作られていなければ失敗させる
function watching() {
  if (!observer) throw new Error("ResizeObserver is not created");
  return observer;
}

beforeEach(() => {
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
      disconnect = vi.fn();
      constructor(callback: () => void) {
        observer = { notify: callback, disconnect: this.disconnect };
      }
      observe() {}
    },
  );
});

describe("折りたたむかの判断(collapsed)", () => {
  it("長く、全文を出していないときだけ、折りたたむ", () => {
    const collapsible = new Collapsible(10);
    expect(collapsible.collapsed).toBe(false);
    collapsible.long = true;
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

  it("たたんだら、カードの上の端が画面の外に出たときは、カードの頭まで戻す", () => {
    const collapsible = new Collapsible(10);
    collapsible.expand();
    const above = card(-50);
    collapsible.collapse(above);
    nextFrame();
    expect(above.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
  });

  it("たたんでも、カードの上の端が画面の中にあれば、動かさない", () => {
    const collapsible = new Collapsible(10);
    collapsible.expand();
    const inside = card(0);
    collapsible.collapse(inside);
    nextFrame();
    expect(inside.scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("入力欄に付ける(attach)", () => {
  // 入力欄の代わり。幅だけを持つ(測る処理は measure ごと置き換えるため)
  function textarea(width: number) {
    return { clientWidth: width } as HTMLTextAreaElement;
  }

  // 測る処理(measure)を、呼ばれたかだけを数えるものに置き換えた Collapsible
  function withoutMeasuring() {
    const collapsible = new Collapsible(10);
    const measure = vi.spyOn(collapsible, "measure").mockImplementation(() => {});
    return { collapsible, measure };
  }

  // 入力欄に付けた後。付けたときに測った1回は数えない
  function attached(input: HTMLTextAreaElement) {
    const { collapsible, measure } = withoutMeasuring();
    const detach = collapsible.attach(input);
    measure.mockClear();
    return { measure, detach };
  }

  // 入力欄の幅を width にして、大きさが変わったと知らせる
  function resizeTo(input: HTMLTextAreaElement, width: number) {
    Object.assign(input, { clientWidth: width });
    watching().notify();
  }

  it("付けた時点で、一度測る", () => {
    const { collapsible, measure } = withoutMeasuring();
    collapsible.attach(textarea(300));
    expect(measure).toHaveBeenCalledOnce();
  });

  it("幅が変わったら、次の描画の前に測り直す", () => {
    const input = textarea(300);
    const { measure } = attached(input);
    resizeTo(input, 200);
    expect(measure).not.toHaveBeenCalled();
    nextFrame();
    expect(measure).toHaveBeenCalledOnce();
  });

  it("幅が同じなら(高さだけが変わった等)、測り直さない", () => {
    const input = textarea(300);
    const { measure } = attached(input);
    resizeTo(input, 300);
    nextFrame();
    expect(measure).not.toHaveBeenCalled();
  });

  it("幅が変わって測り直した後は、その幅のままなら、測り直さない", () => {
    const input = textarea(300);
    const { measure } = attached(input);
    resizeTo(input, 200);
    nextFrame();
    measure.mockClear();
    resizeTo(input, 200);
    nextFrame();
    expect(measure).not.toHaveBeenCalled();
  });

  it("次の描画の前に何度も変わったら、測り直すのは1回だけ", () => {
    const input = textarea(300);
    const { measure } = attached(input);
    resizeTo(input, 200);
    resizeTo(input, 100);
    nextFrame();
    expect(measure).toHaveBeenCalledOnce();
  });

  it("外したら、見張りをやめ、待っている測り直しも取り消す", () => {
    const input = textarea(300);
    const { measure, detach } = attached(input);
    resizeTo(input, 200);
    detach();
    nextFrame();
    expect(watching().disconnect).toHaveBeenCalled();
    expect(measure).not.toHaveBeenCalled();
  });
});

describe("測る(measure)", () => {
  it("入力欄を付ける前は、何もしない(画面の側が、付けるより先に測ることがあるため)", () => {
    const collapsible = new Collapsible(10);
    expect(() => collapsible.measure()).not.toThrow();
    expect(collapsible.long).toBe(false);
  });
});
