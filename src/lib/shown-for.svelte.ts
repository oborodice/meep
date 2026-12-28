// 知らせを出しておく時間(同期の結果・操作の結果・読み上げる画面の名前)
export const NOTICE_SHOWN_MS = 3_000;

// しばらく出してから消すもの(操作の結果・同期の結果等)。
// 消す前にまた出したら、そこから数え直す(前に出したときの時間で、新しく出したものを消さないため)
export class ShownFor {
  #shown = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;

  get shown(): boolean {
    return this.#shown;
  }

  show(): void {
    this.#shown = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => (this.#shown = false), NOTICE_SHOWN_MS);
  }

  // 時間を待たずに消す。部品を消すときにも呼ぶ(消した後に、消す予定が残らないように)
  hide(): void {
    this.#shown = false;
    clearTimeout(this.#timer);
  }
}
