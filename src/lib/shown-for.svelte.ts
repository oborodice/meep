import { dialogOpen, onDialogsClosed } from "./ui/open-dialogs";

// 知らせを出しておく時間(同期の結果・操作の結果・読み上げる画面の名前・変わった確かめの文言)
export const NOTICE_SHOWN_MS = 3_000;

// しばらく出してから消すもの(操作の結果・同期の結果等)。
// 消す前にまた出したら、そこから数え直す(前に出したときの時間で、新しく出したものを消さないため)
export class ShownFor {
  #shown = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #stopWaiting: (() => void) | undefined;

  get shown(): boolean {
    return this.#shown;
  }

  show(): void {
    this.#cancel();
    this.#shown = true;
    this.#timer = setTimeout(() => (this.#shown = false), NOTICE_SHOWN_MS);
  }

  // 読み上げに出るときに出す。モーダルの dialog が開いていれば、全て閉じるまで待つ
  // (後ろに出しても読まれず、閉じる前に消えてしまうため)。待つ間は、前に出したものも消す(残すと、閉じたときに、新しく入った文として読まれないため)
  showWhenReadable(): void {
    if (!dialogOpen()) {
      this.show();
      return;
    }
    this.hide();
    this.#stopWaiting = onDialogsClosed(() => this.show());
  }

  // 時間・dialog が閉じるのを待たずに消す。部品を消すときにも呼ぶ(消した後に、消す予定が残らないように)
  hide(): void {
    this.#cancel();
    this.#shown = false;
  }

  #cancel(): void {
    clearTimeout(this.#timer);
    this.#stopWaiting?.();
  }
}
