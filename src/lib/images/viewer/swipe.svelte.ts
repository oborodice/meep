// 左右に払って前後に移り、下に払って閉じる(大きく見る画面で使う)。払っている間は、中身を指に付いて動かす(offset)。
// 中身が動いて止まる途中で払い始めたら、その位置から指に付ける(止まる位置へ跳ばないように)。
// 払ったとみなすのは、払う向きの大きさ(横は幅、下は高さ)の SWIPE_RATIO 以上動かしたか、速く動かした(FLICK_SPEED 以上で、FLICK_MIN_PX 以上)とき。
// 左へ払うと次(+1)、右へ払うと前(-1)。その先がなければ(端)、少しだけ動いて戻る。
// 横か下かは、動かし始めに大きく動いた方で決め、離すまで変えない(斜めに動かしても、移りながら閉じないように)。
// 上への動き・2本目の指・ブラウザで拡大している間は、払いとみなさない(指2本の拡大・拡大した画像を見回す動きは、ブラウザに任せる)

export type Step = -1 | 1;

// 中身の位置(止まる位置からのずれ。px)
type Offset = { readonly x: number; readonly y: number };
const AT_REST: Offset = { x: 0, y: 0 };

// 払ったとみなす距離(払う所の、払う向きの大きさに対する割合)
const SWIPE_RATIO = 0.2;
// 短くても払ったとみなす速さ(px/ms)と、そのときに要る距離(押しただけの小さなずれで払ったことにならないように)
const FLICK_SPEED = 0.5;
const FLICK_MIN_PX = 30;
// これだけ動くまでは、横か下かを決めない(押しただけの、指の小さなずれ)
export const SLOP_PX = 10;
// 端で、指の動きに対して中身を動かす割合
export const EDGE_RESISTANCE = 1 / 3;

type Options = {
  // その向きに移れるか(端でなければ true)
  canMove: (step: Step) => boolean;
  onswipe: (step: Step) => void;
  onswipedown: () => void;
  // 今、中身が止まる位置からどれだけずれているか
  displacement: () => Offset;
};

// 払っている1本の指。axis は払う向き(x が横、y が下。決まるまでは null)、from は払い始めたときの中身のずれ
type Drag = {
  id: number;
  x: number;
  y: number;
  time: number;
  axis: "x" | "y" | null;
  from: Offset;
};

// 横に動いた量から、移る向き(左へ動いたら次、右へ動いたら前)
function stepOf(dx: number): Step {
  return dx < 0 ? 1 : -1;
}

function zoomed(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1;
}

// 拡大していなければ、指1本の動きは全部こちらで受け、指2本の拡大だけをブラウザに任せる
// (縦の動きを任せると、下に払ったときに、後ろのページのスクロールや、引っ張って読み込み直す動きになり、払いが途中で止まる)。
// 拡大している間は、拡大した画像を見回せるよう、ブラウザに全部任せる
function switchTouchAction(element: HTMLElement, signal: AbortSignal) {
  const update = () => {
    element.style.touchAction = zoomed() ? "auto" : "pinch-zoom";
  };
  update();
  window.visualViewport?.addEventListener("resize", update, { signal });
}

export class Swipe {
  #offset = $state.raw(AT_REST);
  #dragging = $state(false);
  #options: Options;

  constructor(options: Options) {
    this.#options = options;
  }

  // 払っている間の、中身を止まる位置から動かす量。払っていなければ 0
  get offset(): Offset {
    return this.#offset;
  }

  // 払っている最中か(中身を指に付いて動かしている間は、戻すときの動き(transition)を付けない)
  get dragging(): boolean {
    return this.#dragging;
  }

  // 払う所に付ける({@attach})。外すと見張りをやめる
  attach = (element: HTMLElement): (() => void) => {
    let drag: Drag | null = null;

    const reset = () => {
      drag = null;
      this.#offset = AT_REST;
      this.#dragging = false;
    };

    const down = (e: PointerEvent) => {
      // ほかの指が触れている間に触れた指(2本目)は、1本目(isPrimary)にならない。触れたら払いをやめる
      if (!e.isPrimary || e.button !== 0 || zoomed()) {
        reset();
        return;
      }
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        axis: null,
        from: AT_REST,
      };
    };

    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.axis) {
        if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
        const axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
        // 上に動かしたら、払いではない(この指は、離すまで見ない)
        if (axis === "y" && dy < 0) {
          drag = null;
          return;
        }
        drag.axis = axis;
        drag.from = this.#options.displacement();
        this.#dragging = true;
      }
      const { x, y } = drag.from;
      this.#offset =
        drag.axis === "x"
          ? { x: x + (this.#options.canMove(stepOf(dx)) ? dx : dx * EDGE_RESISTANCE), y }
          : // 下に払い始めてから戻しても、止まる位置より上へは動かさない
            { x, y: Math.max(0, y + dy) };
    };

    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { axis } = drag;
      const elapsed = Math.max(1, performance.now() - drag.time);
      const swiped = (distance: number, size: number) =>
        distance >= size * SWIPE_RATIO ||
        (distance / elapsed >= FLICK_SPEED && distance >= FLICK_MIN_PX);
      if (axis === "x") {
        const dx = e.clientX - drag.x;
        const step = stepOf(dx);
        if (swiped(Math.abs(dx), element.clientWidth) && this.#options.canMove(step)) {
          this.#options.onswipe(step);
        }
      } else if (axis === "y" && swiped(e.clientY - drag.y, element.clientHeight)) {
        this.#options.onswipedown();
      }
      reset();
    };

    const controller = new AbortController();
    const { signal } = controller;
    element.addEventListener("pointerdown", down, { signal });
    window.addEventListener("pointermove", move, { signal });
    window.addEventListener("pointerup", up, { signal });
    window.addEventListener("pointercancel", reset, { signal });
    switchTouchAction(element, signal);
    return () => controller.abort();
  };
}
