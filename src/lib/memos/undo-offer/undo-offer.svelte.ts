// 取り消しを出す時間。メモをゴミ箱に入れた直後も、カードで画像を外した直後も、この時間だけ出す
export const UNDO_OFFER_MS = 5_000;

// 少しの間だけ出す取り消し。何を取り消せるか(offered)と、消えるまでの時間を持つ。一度に1つだけ。実際に取り消すのは、出した側
export class UndoOffer<T> {
  #offered = $state.raw<T | null>(null);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #onexpire: () => void;

  // onexpire: 時間が過ぎて、消えたとき(end では呼ばない)
  constructor(onexpire: () => void = () => {}) {
    this.#onexpire = onexpire;
  }

  // 取り消しを出しているもの(出していなければ null)
  get offered(): T | null {
    return this.#offered;
  }

  // 出す。もう出していれば替え、時間も初めから数え直す(止めていても。知らせも出し直すため、
  // マウスを乗せて止めていたまま、離れた知らせが来ないことがある)
  show(offered: T): void {
    this.#offered = offered;
    this.release();
  }

  // 時間を待たずに消す
  end(): void {
    clearTimeout(this.#timer);
    this.#offered = null;
  }

  // 消えるまでの時間を止めて、出したままにする(いつ止めるかは UndoNotice.svelte。読んでいる・押そうとしている途中で消えないように)
  hold(): void {
    clearTimeout(this.#timer);
  }

  // 止めていた時間を、初めから数え直す(離れた後も、少しの間は押せるように)。もう消えていれば、数えない(消えた知らせからも届く)
  release(): void {
    clearTimeout(this.#timer);
    if (this.#offered === null) return;
    this.#timer = setTimeout(() => {
      this.end();
      this.#onexpire();
    }, UNDO_OFFER_MS);
  }
}
