import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EDGE_RESISTANCE, Swipe, type Step } from "./swipe.svelte";

// 指の動きは、本物のブラウザの知らせ(PointerEvent)を、払う所に送って確かめる。
// 払う所は、幅が 500px、高さが 400px(移るのは幅の2割の 100px から、閉じるのは高さの2割の 80px から)

const WIDTH = 500;
const HEIGHT = 400;

let element: HTMLDivElement;
let detach: () => void;
let onswipe: ReturnType<typeof vi.fn<(step: Step) => void>>;
let onswipedown: ReturnType<typeof vi.fn<() => void>>;
// 移れる向き(端を確かめるときに変える)
let movable: Set<Step>;
let swipe: Swipe;
// 今の時刻(払う速さを決めるため、テストから進める)
let now = 0;
// 中身が止まる位置からずれている量(動いて止まる途中を確かめるときに変える)
let displacement = { x: 0, y: 0 };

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

// 上から 100px の所から dy だけ、ms ミリ秒かけて縦に払う(途中の点も1つ送る)
function dragDown(dy: number, ms = 1000) {
  pointer("pointerdown", 300, 100);
  pointer("pointermove", 300, 100 + dy / 2);
  pointer("pointermove", 300, 100 + dy);
  now += ms;
  pointer("pointerup", 300, 100 + dy);
}

beforeEach(() => {
  element = document.createElement("div");
  element.style.width = `${WIDTH}px`;
  element.style.height = `${HEIGHT}px`;
  document.body.append(element);
  onswipe = vi.fn();
  onswipedown = vi.fn();
  movable = new Set([-1, 1]);
  displacement = { x: 0, y: 0 };
  swipe = new Swipe({
    canMove: (step) => movable.has(step),
    onswipe,
    onswipedown,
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

describe("下に払って閉じる", () => {
  it("高さの2割以上払うと知らせ、前後には移らない", () => {
    dragDown(80);
    expect(onswipedown).toHaveBeenCalledOnce();
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("2割に満たなければ、ゆっくり払っても知らせない", () => {
    dragDown(79);
    expect(onswipedown).not.toHaveBeenCalled();
  });

  it("速く払えば、2割に満たなくても知らせる", () => {
    dragDown(50, 100);
    expect(onswipedown).toHaveBeenCalledOnce();
  });

  it("払ってから、始めの所の近くまで戻して離したら、知らせない(やめられるように)", () => {
    pointer("pointerdown", 300, 100);
    pointer("pointermove", 300, 300);
    pointer("pointermove", 300, 120);
    now += 1000;
    pointer("pointerup", 300, 120);
    expect(onswipedown).not.toHaveBeenCalled();
  });

  it("その先の画像がなくても(1枚だけ)、閉じられる", () => {
    movable = new Set();
    dragDown(80);
    expect(onswipedown).toHaveBeenCalledOnce();
  });

  it("上に払っても、知らせず、動かさない。そのまま下へ戻しても同じ", () => {
    pointer("pointerdown", 300, 200);
    pointer("pointermove", 300, 100);
    expect(swipe.dragging).toBe(false);
    pointer("pointermove", 300, 390);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    pointer("pointerup", 300, 390);
    expect(onswipedown).not.toHaveBeenCalled();
  });
});

describe("斜めに払う", () => {
  it("縦に大きく動かし始めたら、その後に横へ動かしても、下にだけ動かす(移らずに閉じる)", () => {
    pointer("pointerdown", 300, 0);
    pointer("pointermove", 290, 11);
    pointer("pointermove", 100, 90);
    expect(swipe.offset).toEqual({ x: 0, y: 90 });
    pointer("pointerup", 100, 90);
    expect(onswipedown).toHaveBeenCalledOnce();
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("横に大きく(縦と同じだけでも)動かし始めたら、その後に下へ動かしても、横にだけ動かす(閉じずに移る)", () => {
    pointer("pointerdown", 300, 0);
    pointer("pointermove", 290, 10);
    pointer("pointermove", 150, 390);
    expect(swipe.offset).toEqual({ x: -150, y: 0 });
    pointer("pointerup", 150, 390);
    expect(onswipe).toHaveBeenCalledExactlyOnceWith(1);
    expect(onswipedown).not.toHaveBeenCalled();
  });
});

describe("払っている間", () => {
  it("中身を指に付いて動かし、離したら 0 に戻す", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 250);
    expect(swipe.offset).toEqual({ x: -50, y: 0 });
    expect(swipe.dragging).toBe(true);
    pointer("pointerup", 250);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    expect(swipe.dragging).toBe(false);
  });

  it("下に払うときも指に付いて動かし、始めの所より上へ戻しても、止まる位置より上へは動かさない", () => {
    pointer("pointerdown", 300, 100);
    pointer("pointermove", 300, 150);
    expect(swipe.offset).toEqual({ x: 0, y: 50 });
    expect(swipe.dragging).toBe(true);
    pointer("pointermove", 300, 20);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
  });

  it("端では、指の動きの一部しか動かさない(それ以上ないと分かるように)", () => {
    movable = new Set([1]);
    pointer("pointerdown", 100);
    pointer("pointermove", 190);
    expect(swipe.offset.x).toBeCloseTo(90 * EDGE_RESISTANCE);
  });

  it("ちょうど 10px 動かしたら、動かし始める", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 290);
    expect(swipe.offset).toEqual({ x: -10, y: 0 });
    expect(swipe.dragging).toBe(true);
  });

  it("中身が動いて止まる途中なら、動かし始めたときの位置から指に付いて動かす(止まる位置へ跳ばない)", () => {
    displacement = { x: 300, y: 30 };
    pointer("pointerdown", 300);
    displacement = { x: 200, y: 20 };
    pointer("pointermove", 250);
    expect(swipe.offset).toEqual({ x: 150, y: 20 });
    displacement = { x: 100, y: 10 };
    pointer("pointermove", 240);
    expect(swipe.offset).toEqual({ x: 140, y: 20 });
  });

  it("下に払うときも、中身が動いて止まる途中なら、その位置から動かす", () => {
    displacement = { x: 200, y: 20 };
    pointer("pointerdown", 300, 100);
    pointer("pointermove", 300, 150);
    expect(swipe.offset).toEqual({ x: 200, y: 70 });
  });

  it("押した指とは別の指の動きでは、動かさない", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 200, 0, { pointerId: 2, isPrimary: false });
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    expect(swipe.dragging).toBe(false);
  });

  it("指の小さなずれ(10px 未満)では、まだ動かさない", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 291, 3);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    expect(swipe.dragging).toBe(false);
  });
});

describe("払いとみなさないもの", () => {
  it("上に動かしたら、その後に横へ動かしても払いとみなさない", () => {
    pointer("pointerdown", 300, 100);
    pointer("pointermove", 295, 60);
    pointer("pointermove", 100, 60);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    pointer("pointerup", 100, 60);
    expect(onswipe).not.toHaveBeenCalled();
  });

  it("2本目の指が触れたら、払いをやめる(指2本の拡大に任せる)", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 250);
    pointer("pointerdown", 400, 0, { pointerId: 2, isPrimary: false });
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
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

  it("2本目の指が触れたら、下への払いもやめる", () => {
    pointer("pointerdown", 300, 100);
    pointer("pointermove", 300, 300);
    pointer("pointerdown", 400, 0, { pointerId: 2, isPrimary: false });
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    pointer("pointerup", 300, 300);
    expect(onswipedown).not.toHaveBeenCalled();
  });

  it("途中で止められたら(pointercancel)、移らずに戻す", () => {
    pointer("pointerdown", 300);
    pointer("pointermove", 100);
    pointer("pointercancel", 100);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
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
    dragDown(200);
    expect(swipe.offset).toEqual({ x: 0, y: 0 });
    expect(onswipe).not.toHaveBeenCalled();
    expect(onswipedown).not.toHaveBeenCalled();
  });

  it("見張りをやめたら、払っても何もしない", () => {
    detach();
    drag(300, 100);
    expect(onswipe).not.toHaveBeenCalled();
  });
});

describe("ブラウザに任せる動き(touch-action)", () => {
  it("拡大していなければ、指2本の拡大だけをブラウザに任せる(縦の動きも、後ろのページのスクロールにせずに受ける)", () => {
    expect(element.style.touchAction).toBe("pinch-zoom");
  });

  it("見張りをやめたら、拡大しても切り替えない", () => {
    detach();
    vi.spyOn(window.visualViewport!, "scale", "get").mockReturnValue(2);
    window.visualViewport!.dispatchEvent(new Event("resize"));
    expect(element.style.touchAction).toBe("pinch-zoom");
  });

  it("拡大したら全部をブラウザに任せ、戻したらまた指1本の動きを受ける", () => {
    const scale = vi.spyOn(window.visualViewport!, "scale", "get").mockReturnValue(2);
    window.visualViewport!.dispatchEvent(new Event("resize"));
    expect(element.style.touchAction).toBe("auto");
    scale.mockReturnValue(1);
    window.visualViewport!.dispatchEvent(new Event("resize"));
    expect(element.style.touchAction).toBe("pinch-zoom");
  });
});
