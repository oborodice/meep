import { fitHeight } from "../../autosize";
import { reservedTop } from "../../focus/scroll-padding";
import { onTextStyleChange } from "../../text-style";

// 折りたたむまでの行数(全てのメモのカードとゴミ箱のカードで共通。どちらも CardBody で使う)
const COLLAPSED_LINES = 10;

// 長い本文を、決まった行数で止めて折りたたむ(一覧で場所を取りすぎないように)。カード1枚ごとに1つ作る。
// 全文は「全て表示」を押したときと、本文を選んで書き始めたとき(続きが隠れたまま編集しないように)に出す。
// 入力欄から離れても勝手にはたたまない(画面が急に縮み、見ていた場所がずれないように)
export class Collapsible {
  // 本文が lines 行を超えているか
  #long = $state(false);
  // 全文を出しているか
  #expanded = $state(false);
  // 折りたたんだときの入力欄の高さ(px)
  #height = $state(0);
  readonly collapsed = $derived(this.#long && !this.#expanded);

  #lines: number;
  #textarea: HTMLTextAreaElement | undefined;

  constructor(lines = COLLAPSED_LINES) {
    this.#lines = lines;
  }

  get long(): boolean {
    return this.#long;
  }

  get expanded(): boolean {
    return this.#expanded;
  }

  get height(): number {
    return this.#height;
  }

  // 入力欄に付ける({@attach collapsible.attach})。付けた時点で一度確かめる(画面の側の $effect が先に動き、
  // まだ入力欄を知らないことがあるため)。幅が変わったとき(画面の回転・ウィンドウの大きさの変更)は、
  // 折り返しが変わるため確かめ直す。
  // 確かめ直すのは次の描画の前まで待つ。知らせを受けたその場で入力欄の高さを変えると、その変化がまた同じ描画の中で
  // 知らされ、ブラウザが「ResizeObserver loop completed with undelivered notifications.」の警告を出すため。
  // 付けた時点では、高さは合わせない(先に付けた autosize が合わせている。カードの数だけ繰り返すと、一覧を開くのが遅くなる)。
  // アロー関数にしているのは、{@attach collapsible.attach} と関数だけを渡しても this がこの Collapsible を指すように
  attach = (textarea: HTMLTextAreaElement) => {
    this.#textarea = textarea;
    this.#checkLength(textarea);
    let width = textarea.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (textarea.clientWidth === width) return;
      width = textarea.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.measure());
    });
    observer.observe(textarea);
    // 文字の間・行の高さが変わったときも、折り返しと1行の高さが変わるため確かめ直す
    const stopWatching = onTextStyleChange(() => this.measure());
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      stopWatching();
    };
  };

  // 高さを中身に合わせ直し、折りたたむほど長いかを確かめる。本文が変わったときに呼ぶ
  measure(): void {
    const textarea = this.#textarea;
    if (!textarea) return;
    fitHeight(textarea);
    this.#checkLength(textarea);
  }

  // 折りたたむほど長いかを確かめ、折りたたんだときの高さを決める
  #checkLength(textarea: HTMLTextAreaElement): void {
    const style = getComputedStyle(textarea);
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
    const paddingTop = parseFloat(style.paddingTop);
    const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    // scrollHeight は中身と上下の余白の高さ(折りたたんでいても全文の高さ)
    this.#long =
      textarea.scrollHeight >
      lineHeight * this.#lines + paddingTop + parseFloat(style.paddingBottom) + 1;
    // 下の余白は含めない(含めると、次の行の頭が余白に少しのぞくため)
    this.#height = lineHeight * this.#lines + paddingTop + border;
  }

  expand(): void {
    this.#expanded = true;
  }

  // たたんだらカードの上の端が上の列の裏(画面の外も含む)に出たときは、カードの頭まで戻す
  // (どこを見ていたか分からなくならないように)。戻す先も上の列の下になる
  // (scrollIntoView は、ページの scroll-padding を避けて止める。scroll-padding.ts)
  collapse(card: HTMLElement): void {
    this.#expanded = false;
    requestAnimationFrame(() => {
      if (card.getBoundingClientRect().top < reservedTop()) card.scrollIntoView({ block: "start" });
    });
  }

  toggle(card: HTMLElement): void {
    if (this.#expanded) this.collapse(card);
    else this.expand();
  }
}
