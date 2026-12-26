import { DOUBLE_PRESS_MS } from "../../stray-press";

// 画像を保存するボタンを、1度押したら1度だけ保存するようにする(大きく見る画面と、カードのサムネイルのダウンロード)。
// 済むまでは、もう一度は始めない(スマホで、共有の画面を2度呼ばないように)。
// PC ではすぐ済むため、済んだ後も、始めてから、続けて2度押したとみなす時間が過ぎるまでは始めない
// (1度目を離してから2度目を離すまでで数える。2度目に触れた時で数える stray-press.ts より、2度目を押している分だけ短い)
export class Saving {
  #running = $state(false);
  #justPressed = $state(false);

  // 保存している途中か(待っていることを伝える)
  get running(): boolean {
    return this.#running;
  }

  // 今は押せないか
  get inactive(): boolean {
    return this.#running || this.#justPressed;
  }

  async run(save: () => Promise<void>): Promise<void> {
    if (this.inactive) return;
    this.#running = true;
    this.#justPressed = true;
    setTimeout(() => (this.#justPressed = false), DOUBLE_PRESS_MS);
    try {
      await save();
    } finally {
      this.#running = false;
    }
  }
}
