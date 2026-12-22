import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDGE_RESISTANCE, Swipe, type Step } from "./swipe.svelte";

// 指の動きは、本物のブラウザの知らせ(PointerEvent)を、払う所に送って確かめる。
// 払う所の幅は 500px(移るのは、幅の2割の 100px から)

const WIDTH = 500;

let element: HTMLDivElement;
let detach: () => void;
let onswipe: ReturnType<typeof vi.fn<(step: Step) => void>>;
// 移れる向き(端を確かめるときに変える)
let movable: Set<Step>;
let swipe: Swipe;
// 今の時刻(払う速さを決めるため、テストから進める)
let now = 0;
// 中身が止まる位置からずれている量(動いて止まる途中を確かめるときに変える)
let displacement = 0;

function pointer(type: string, x: number, y = 0, init: PointerEventInit = {}) {
  const target = type === "pointerdown" ? element : window;
  target.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      clientX: x,
      clientY: y,
      bubbles: true,
      ...init,
    }),
  );
}

// x0 から x1 まで、ms ミリ秒かけて横に払う(途中の点も1つ送る)
function drag(x0: number, x1: number, ms = 1000) {
  pointer("pointerdown", x0);
  pointer("pointermove", (x0 + x1) / 2);
  pointer("pointermove", x1);
  now += ms;
  pointer("pointerup", x1);
}

beforeEach(() => {
  element = document.createElement("div");
  element.style.width = `${WIDTH}px`;
  element.style.height = "300px";
  document.body.append(element);
  onswipe = vi.fn();
  movable = new Set([-1, 1]);
  displacement = 0;
  swipe = new Swipe({
    canMove: (step) => movable.has(step),
    onswipe,
    displacement: () => displacement,
  });
  detach = swipe.attach(element);
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

afterEach(() => {
  detach();
  element.remove();
});

describe("移る", () => {
  it("左へ幅の2割以上払うと次へ(+1)、右へ払うと前へ(-1)移る", () => {
    drag(300, 200);
    expect(onswipe).toHaveBeenLastCalledWith(1);
    drag(200, 300);
    expect(onswipe).toHaveBeenLastCalledWith(-1);
    expect(onswipe).toHaveBeenCalledTimes(2);
  });

  it("2割に満たなければ、ゆっくり払っても移らない", () => {
    drag(300, 201);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("速く払えば、2割に満たなくても移る", () => {
    drag(300, 240, 100);
    expect(onswipe).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("速さが 0.5px/ms ちょうどなら移り、それより遅ければ移らない", () => {
    drag(300, 270, 60);
    expect(onswipe).toHaveBeenCalledExactlyOnceWith(1);
    drag(300, 270, 61);
    expect(onswipe).toHaveBeenCalledTimes(1);
  });

  it("速くても、少し(30px 未満)しか動かしていなければ移らない", () => {
    drag(300, 271, 10);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("その先がなければ(端)、払っても移らない", () => {
    movable = new Set([-1]);
    drag(300, 100);
    expect(onswipe).not.toHaveBeenCalled();
  });
});

describe("払っている間", () => {
  it("中身を指に付いて動かし、離したら 0 に戻す", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 250);
    expect(swipe.offset).toBe(-50);
    expect(swipe.dragging).toBe(true);
    pointer("pointerup", 250);
    expect(swipe.offset).toBe(0);
    expect(swipe.dragging).toBe(false);
  });

  it("端では、指の動きの一部しか動かさない(それ以上ないと分かるように)", () => {
    movable = new Set([1]);
    pointer("pointerdown", 100);
    pointer("pointermove", 190);
    expect(swipe.offset).toBeCloseTo(90 * EDGE_RESISTANCE);
  });

  it("ちょうど 10px 動かしたら、動かし始める", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 290);
    expect(swipe.offset).toBe(-10);
    expect(swipe.dragging).toBe(true);
  });

  it("中身が動いて止まる途中なら、動かし始めたときの位置から指に付いて動かす(止まる位置へ跳ばない)", () => {
    displacement = 300;
    pointer("pointerdown", 300);
    displacement = 200;
    pointer("pointermove", 250);
    expect(swipe.offset).toBe(150);
    displacement = 100;
    pointer("pointermove", 240);
    expect(swipe.offset).toBe(140);
  });

  it("押した指とは別の指の動きでは、動かさない", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 200, 0, { pointerId: 2, isPrimary: false });
    expect(swipe.offset).toBe(0);
    expect(swipe.dragging).toBe(false);
  });

  it("指の小さなずれ(10px 未満)では、まだ動かさない", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 291, 3);
    expect(swipe.offset).toBe(0);
    expect(swipe.dragging).toBe(false);
  });
});

describe("払いとみなさないもの", () => {
  it("縦に動かしたら、その後に横へ動かしても払いとみなさない(縦のスクロールに任せる)", () => {
    pointer("pointerdown", 300, 0);
    pointer("pointermove", 295, 40);
    pointer("pointermove", 100, 40);
    expect(swipe.offset).toBe(0);
    pointer("pointerup", 100, 40);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("2本目の指が触れたら、払いをやめる(指2本の拡大に任せる)", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 250);
    pointer("pointerdown", 400, 0, { pointerId: 2, isPrimary: false });
    expect(swipe.offset).toBe(0);
    pointer("pointermove", 100);
    pointer("pointerup", 100);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("2本の指を離した後なら、また払える", () => {
    pointer("pointerdown", 300);
    pointer("pointerdown", 400, 0, { pointerId: 2, isPrimary: false });
    pointer("pointerup", 300);
    pointer("pointerup", 400, 0, { pointerId: 2, isPrimary: false });
    drag(300, 100);
    expect(onswipe).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("途中で止められたら(pointercancel)、移らずに戻す", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 100);
    pointer("pointercancel", 100);
    expect(swipe.offset).toBe(0);
    pointer("pointerup", 100);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("マウスの左ボタン以外では払わない", () => {
    pointer("pointerdown", 300, 0, { button: 2 });
    pointer("pointermove", 100);
    pointer("pointerup", 100);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("ブラウザで拡大している間は払わない(拡大した画像を見回す動きに任せる)", () => {
    vi.spyOn(window.visualViewport!, "scale", "get").mockReturnValue(2);
    drag(300, 100);
    expect(swipe.offset).toBe(0);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("見張りをやめたら、払っても何もしない", () => {
    detach();
    drag(300, 100);
    expect(onswipe).not.toHaveBeenCalled();
  });
});

describe("ブラウザに任せる動き(touch-action)", () => {
  it("拡大していなければ、縦のスクロールと指2本の拡大だけをブラウザに任せる", () => {
    expect(element.style.touchAction).toBe("pan-y pinch-zoom");
  });

  it("見張りをやめたら、拡大しても切り替えない", () => {
    detach();
    vi.spyOn(window.visualViewport!, "scale", "get").mockReturnValue(2);
    window.visualViewport!.dispatchEvent(new Event("resize"));
    expect(element.style.touchAction).toBe("pan-y pinch-zoom");
  });

  it("拡大したら全部をブラウザに任せ、戻したらまた横の動きを受ける", () => {
    const scale = vi.spyOn(window.visualViewport!, "scale", "get").mockReturnValue(2);
    window.visualViewport!.dispatchEvent(new Event("resize"));
    expect(element.style.touchAction).toBe("auto");
    scale.mockReturnValue(1);
    window.visualViewport!.dispatchEvent(new Event("resize"));
    expect(element.style.touchAction).toBe("pan-y pinch-zoom");
  });
});
