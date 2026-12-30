import { isImeKey } from "../../../ime";
import { onTextStyleChange } from "../../../text-style";
import { urlAt } from "./link";
import { textPositions } from "./text-position";

type Current = {
  url: string;
  // 吹き出しを置く目安の位置(入力欄を囲む枠の左上から)。カーソルの行の文字の上端・下端と、URL の始まり
  lineTop: number;
  lineBottom: number;
  left: number;
  // カーソルの行が、本文の最後の行か
  lastLine: boolean;
};

// 端数も含む幅。折り返す位置は、1px に満たない変化でも変わるため
function measureWidth(textarea: HTMLTextAreaElement): number {
  return textarea.getBoundingClientRect().width;
}

// カーソルが URL の上にあるときだけ、カーソルの行のすぐ下(最後の行では、すぐ上)に出す「リンクを開く」の吹き出し。カード1枚ごとに1つ作る。
// 本文は常に入力欄なので、URL そのものはリンクにできないため、これで補う。
// 本文の上に重ねて出す(カードの高さを変えないように)
export class LinkBubble {
  // 出している URL と、吹き出しを置く目安の位置。出していないときは null
  #current = $state<Current | null>(null);
  // 入力欄と吹き出しの要素。どちらも画面の表示には使わないため、$state にせず、付けたときに覚える(attachTextarea・attachBubble)
  #textarea: HTMLTextAreaElement | undefined;
  #bubble: HTMLElement | undefined;
  // Esc で閉じたときのカーソルの位置。カーソルを動かすまでは出し直さない(選び直したときの update で、また出ないように)
  #closedAt: number | null = null;
  // 位置を最後に測ったときの、本文と、入力欄の幅と、中の送り
  #measured = { value: "", width: 0, scrollTop: 0 };

  // hintId: 出している間、入力欄の説明にする案内(OpenLinkBubble が出す)の ID。カードごとに違う ID を渡す
  readonly hintId: string;

  constructor(hintId: string) {
    this.hintId = hintId;
  }

  get current(): Current | null {
    return this.#current;
  }

  // 入力欄・吹き出しに付ける({@attach bubble.attachTextarea}・{@attach bubble.attachBubble})。
  // どちらもアロー関数にしているのは、関数だけを渡しても this がこの LinkBubble を指すように。
  // 吹き出しは、消えたら忘れる
  attachTextarea = (textarea: HTMLTextAreaElement) => {
    this.#textarea = textarea;
  };

  attachBubble = (bubble: HTMLElement) => {
    this.#bubble = bubble;
    return () => {
      this.#bubble = undefined;
    };
  };

  // 入力欄に付ける属性(長すぎるときの知らせの説明等)に、出している間だけ案内を足す。
  // 吹き出しは入力欄の後ろにあり、出ても読み上げでは気付けないため。
  // すぐ読む囲みにしないのは、URL の上でカーソルを動かすたびに読み上げてしまうため
  describe<T extends { "aria-describedby"?: string }>(attributes: T): T {
    if (!this.#current) return attributes;
    const ids = [attributes["aria-describedby"], this.hintId].filter(Boolean).join(" ");
    return { ...attributes, "aria-describedby": ids };
  }

  // カーソルが動いたとき(onselectionchange)と、入力欄が選び直されたとき(onfocus)に呼ぶ。
  // 後者は、リンクを開いて戻ってきたとき等、カーソルが動かないまま選び直されることがあるため
  update() {
    const textarea = this.#textarea;
    if (!textarea || document.activeElement !== textarea) return;
    // 範囲を選んでいるときは出さない(コピー等の邪魔をしないように)。
    // カーソルの位置は入力欄の中身に対する位置なので、本文も memo.body(入力の直後は古いことがある)ではなく入力欄から読む
    const { value, selectionStart, selectionEnd } = textarea;
    const caret = selectionStart === selectionEnd ? selectionStart : null;
    if (caret !== this.#closedAt) this.#closedAt = null;
    const found = caret !== null && this.#closedAt === null ? urlAt(value, caret) : null;
    this.#current = found && {
      url: found.url,
      ...this.#position(textarea, found.start, selectionStart),
    };
  }

  // 吹き出しに付ける({@attach bubble.followTextarea})。出している間、入力欄の幅(スマホを横にした等)や
  // 文字の設定が変わって、URL の位置がずれたら、置き直す。
  // 文字の間等は、入力欄の大きさを変えないことがある(行の数が変わらないとき)ため、別に見張る
  followTextarea = () => {
    const textarea = this.#textarea!;
    const resizes = new ResizeObserver(() => {
      // 見張り始めの知らせと、高さだけの変化(幅に合わせて、高さが後から変わる)では測り直さない
      // (位置は変わらず、長い本文では測るのに時間がかかるため)。
      // 高さが変わって、中の送り(スクロール)が戻ったら、位置も変わるため測り直す(折りたたんだ欄を選び直して、全文が出たとき)。
      // 本文が替わったときも測り直す(吹き出しを選んでいる間に、ほかの端末で上に行が足されたとき)。替わると、カーソルは本文の終わりに移るため、
      // 付いていけるのは、本文が同じ URL で終わるときだけ
      const { value, width, scrollTop } = this.#measured;
      if (
        measureWidth(textarea) === width &&
        textarea.scrollTop === scrollTop &&
        textarea.value === value
      )
        return;
      this.#reposition();
    });
    resizes.observe(textarea);
    const stopWatchingStyle = onTextStyleChange(() => this.#reposition());
    return () => {
      resizes.disconnect();
      stopWatchingStyle();
    };
  };

  // 出したまま、位置だけを今のものにする。update と違い、吹き出しを選んでいるとき(Tab で移った)も動かす。
  // 本文が変わって、カーソルの所が別の URL になっていたら、何もしない
  // (出し直すか消すかは update が決める。選んでいる吹き出しを消すと、選択がページの頭に落ちるため)
  #reposition() {
    const textarea = this.#textarea;
    if (!textarea || !this.#current) return;
    const { url } = this.#current;
    const found = urlAt(textarea.value, textarea.selectionStart);
    if (found?.url !== url) return;
    this.#current = { url, ...this.#position(textarea, found.start, textarea.selectionStart) };
  }

  // 入力欄・吹き出しから離れたときに呼ぶ。入力欄から吹き出しへ移るとき(Tab)と、その逆は、消さずに残す
  hideUnlessTo(next: EventTarget | null) {
    if (next === this.#bubble || next === this.#textarea) return;
    this.#current = null;
    this.#closedAt = null;
  }

  // 入力欄・吹き出しの keydown に付ける。Esc で吹き出しだけを閉じる(マウスを動かさなくても消せるように。WCAG の 1.4.13)。
  // 手前の1つだけを閉じるため、ほかの Esc(狭い画面のサイドバーを閉じる。AppShell.svelte)には、済んだと伝える(preventDefault)。
  // 選択は動かさない。吹き出しを選んでいたら、吹き出しと一緒に消えないよう、入力欄に戻す
  closeOnEscape = (e: KeyboardEvent) => {
    if (!this.#current || e.key !== "Escape" || isImeKey(e)) return;
    e.preventDefault();
    const textarea = this.#textarea;
    this.#closedAt = textarea?.selectionStart ?? null;
    if (document.activeElement === this.#bubble) textarea?.focus();
    this.#current = null;
  };

  // 吹き出しを置く({@attach} で吹き出しに付け、current が変わるたびに呼ぶ)。幅は出してみないと分からないため、出した後に決める。
  // 縦は、カーソルの行の文字のすぐ下に出す(上に出すと、前の行の文字を隠すため)。
  // ただし最後の行では、すぐ上に出す。下には、選んでいる間だけ出す画像の「×」・「画像を添付」があり、
  // 吹き出しが重なると、それらを押したつもりでリンクが開くため。前の行の文字を隠す方が、まだ困らない。
  // 横は、右にはみ出すときは、右の端に収まるまで左に寄せる
  place(bubble: HTMLElement, current: Current) {
    const width = bubble.offsetParent?.clientWidth ?? 0;
    const top = current.lastLine ? current.lineTop - bubble.offsetHeight : current.lineBottom;
    bubble.style.top = `${top}px`;
    bubble.style.left = `${Math.max(0, Math.min(current.left, width - bubble.offsetWidth))}px`;
  }

  // 左は URL の始まりにそろえる(カーソルを URL の中で動かしても、吹き出しが動かないように)。
  // URL が折り返して前の行から始まっているときは、行の左端にそろえる。
  // 最後の行かは、後ろに改行がなく、本文の終わりがカーソルと同じ行にあるかで見る(後ろの文字が折り返して次の行に続くときも、最後の行ではない)。
  // 改行があれば、本文の終わりは測らない(その行より後を並べずに済むように)
  #position(textarea: HTMLTextAreaElement, urlStart: number, caret: number) {
    const { value } = textarea;
    this.#measured = {
      value,
      width: measureWidth(textarea),
      scrollTop: textarea.scrollTop,
    };
    const inLastParagraph = !value.includes("\n", caret);
    const [line, start, end] = textPositions(
      textarea,
      caret,
      urlStart,
      inLastParagraph ? value.length : caret,
    );
    const lineTop = textarea.offsetTop + line.top;
    return {
      lineTop,
      lineBottom: lineTop + line.height,
      left: textarea.offsetLeft + (start.top === line.top ? start.left : 0),
      lastLine: inLastParagraph && end.top === line.top,
    };
  }
}
