// 左右に払って、前後に移る(大きく見る画面で使う)。払っている間は、中身を指に付いて動かす(offset)。
// 中身が動いて止まる途中で払い始めたら、その位置から指に付ける(止まる位置へ跳ばないように)。
// 移るのは、幅の SWIPE_RATIO 以上払ったか、速く払った(FLICK_SPEED 以上で、FLICK_MIN_PX 以上)とき。
// 左へ払うと次(+1)、右へ払うと前(-1)。その先がなければ(端)、少しだけ動いて戻る。
// 縦の動き・2本目の指・ブラウザで拡大している間は、払いとみなさない(縦のスクロール・指2本の拡大・拡大した画像を見回す動きに任せる)

export type Step = -1 | 1;

// 移るのに払う距離(中身の幅に対する割合)
const SWIPE_RATIO = 0.2;
// 短くても移る、払う速さ(px/ms)と、そのときに要る距離(押しただけの小さなずれで移らないように)
const FLICK_SPEED = 0.5;
const FLICK_MIN_PX = 30;
// これだけ動くまでは、縦か横かを決めない(押しただけの、指の小さなずれ)
export const SLOP_PX = 10;
// 端で、指の動きに対して中身を動かす割合
export const EDGE_RESISTANCE = 1 / 3;

type Options = {
  // その向きに移れるか(端でなければ true)
  canMove: (step: Step) => boolean;
  onswipe: (step: Step) => void;
  // 今、中身が止まる位置から横にどれだけずれているか(px)
  displacement: () => number;
};

// 払っている1本の指。from は、払い始めたときの中身のずれ(px)
type Drag = { id: number; x: number; y: number; time: number; horizontal: boolean; from: number };

// 横に動いた量から、移る向き(左へ動いたら次、右へ動いたら前)
function stepOf(dx: number): Step {
  return dx < 0 ? 1 : -1;
}

function zoomed(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1;
}

export class Swipe {
  #offset = $state(0);
  #dragging = $state(false);
  #options: Options;

  constructor(options: Options) {
    this.#options = options;
  }

  // 払っている間の、中身を止まる位置から動かす量(px)。払っていなければ 0
  get offset(): number {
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
      this.#offset = 0;
      this.#dragging = false;
    };

    // 拡大していなければ、横の動きはこちらで受け、縦のスクロールと指2本の拡大はブラウザに任せる。
    // 拡大している間は、拡大した画像を見回せるよう、ブラウザに全部任せる
    const updateTouchAction = () => {
      element.style.touchAction = zoomed() ? "auto" : "pan-y pinch-zoom";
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
        horizontal: false,
        from: 0,
      };
    };

    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.horizontal) {
        if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
        // 縦に動かしたら、払いではない(この指は、離すまで見ない)
        if (Math.abs(dy) > Math.abs(dx)) {
          drag = null;
          return;
        }
        drag.horizontal = true;
        drag.from = this.#options.displacement();
        this.#dragging = true;
      }
      this.#offset = drag.from + (this.#options.canMove(stepOf(dx)) ? dx : dx * EDGE_RESISTANCE);
    };

    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.horizontal) {
        const dx = e.clientX - drag.x;
        const distance = Math.abs(dx);
        const speed = distance / Math.max(1, performance.now() - drag.time);
        const far =
          distance >= element.clientWidth * SWIPE_RATIO ||
          (speed >= FLICK_SPEED && distance >= FLICK_MIN_PX);
        const step = stepOf(dx);
        if (far && this.#options.canMove(step)) this.#options.onswipe(step);
      }
      reset();
    };

    updateTouchAction();
    const controller = new AbortController();
    const { signal } = controller;
    element.addEventListener("pointerdown", down, { signal });
    window.addEventListener("pointermove", move, { signal });
    window.addEventListener("pointerup", up, { signal });
    window.addEventListener("pointercancel", reset, { signal });
    window.visualViewport?.addEventListener("resize", updateTouchAction, { signal });
    return () => controller.abort();
  };
}
