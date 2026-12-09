// 左右に払って、前後に移る(大きく見る画面で使う)。払っている間は、中身を指に付いて動かす(offset)。
// 移るのは、幅の SWIPE_RATIO 以上払ったか、速く払った(FLICK_SPEED 以上で、FLICK_MIN_PX 以上)とき。
// 左へ払うと次(+1)、右へ払うと前(-1)。その先がなければ(端)、少しだけ動いて戻る。
// 縦の動き・2本目の指・ブラウザで拡大している間は、払いとみなさない(縦のスクロール・指2本の拡大・拡大した画像を見回す動きに任せる)

export type Step = -1 | 1;

// 移るのに払う距離(中身の幅に対する割合)
export const SWIPE_RATIO = 0.2;
// 短くても移る、払う速さ(px/ms)と、そのときに要る距離(押しただけの小さなずれで移らないように)
export const FLICK_SPEED = 0.5;
export const FLICK_MIN_PX = 30;
// これだけ動くまでは、縦か横かを決めない(押しただけの、指の小さなずれ)
export const SLOP_PX = 10;
// 端で、指の動きに対して中身を動かす割合
export const EDGE_RESISTANCE = 1 / 3;

type Options = {
  // その向きに移れるか(端でなければ true)
  canMove: (step: Step) => boolean;
  onswipe: (step: Step) => void;
};

// 払っている1本の指
type Drag = { id: number; x: number; y: number; time: number; horizontal: boolean };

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

  // 払っている間の、中身を動かす量(px)。払っていなければ 0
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
        this.#dragging = true;
      }
      this.#offset = this.#options.canMove(stepOf(dx)) ? dx : dx * EDGE_RESISTANCE;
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
    element.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", reset);
    window.visualViewport?.addEventListener("resize", updateTouchAction);
    return () => {
      element.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", reset);
      window.visualViewport?.removeEventListener("resize", updateTouchAction);
    };
  };
}
