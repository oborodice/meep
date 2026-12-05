import { urlAt } from './link'
import { textPosition } from './text-position'

type Current = {
  url: string
  // 吹き出しを置く目安の位置(入力欄を囲む枠の左上から)。上はカーソルの行の下端、左は URL の始まり
  top: number
  left: number
}

// カーソルが URL の上にあるときだけ、カーソルの行のすぐ下に出す「リンクを開く」の吹き出し。カード1枚ごとに1つ作る。
// 本文は常に入力欄なので、URL そのものはリンクにできないため、これで補う。
// 本文の上に重ねて出す(カードの高さを変えないように)
export class LinkBubble {
  // 出している URL と、吹き出しを置く目安の位置。出していないときは null
  current = $state<Current | null>(null)
  // 吹き出しの要素(bind:this で受け取る)
  element: HTMLAnchorElement | undefined

  #textarea: HTMLTextAreaElement | undefined

  // 入力欄に付ける({@attach bubble.attach})。
  // アロー関数にしているのは、{@attach bubble.attach} と関数だけを渡しても this がこの LinkBubble を指すように
  attach = (textarea: HTMLTextAreaElement) => {
    this.#textarea = textarea
  }

  // カーソルが動いたとき(onselectionchange)と、入力欄が選び直されたとき(onfocus)に呼ぶ。
  // 後者は、リンクを開いて戻ってきたとき等、カーソルが動かないまま選び直されることがあるため
  update() {
    const textarea = this.#textarea
    if (!textarea || document.activeElement !== textarea) return
    // 範囲を選んでいるときは出さない(コピー等の邪魔をしないように)。
    // カーソルの位置は入力欄の中身に対する位置なので、本文も memo.body(入力の直後は古いことがある)ではなく入力欄から読む
    const { value, selectionStart, selectionEnd } = textarea
    const found = selectionStart === selectionEnd ? urlAt(value, selectionStart) : null
    this.current = found && { url: found.url, ...this.#position(textarea, found.start, selectionStart) }
  }

  // 入力欄・吹き出しから離れたときに呼ぶ。入力欄から吹き出しへ移るとき(Tab)と、その逆は、消さずに残す
  hideUnlessTo(next: EventTarget | null) {
    if (next !== this.element && next !== this.#textarea) this.current = null
  }

  // 吹き出しを置く({@attach} で吹き出しに付け、current が変わるたびに呼ぶ)。幅は出してみないと分からないため、出した後に決める。
  // 縦は、いつもカーソルの行のすぐ下に出す。最後の行では本文の下の余白にはみ出すが、上に出すと前の行の文字を隠すため、こちらにした。
  // 横は、右にはみ出すときは、右の端に収まるまで左に寄せる
  place(bubble: HTMLElement, current: Current) {
    const width = bubble.offsetParent?.clientWidth ?? 0
    bubble.style.top = `${current.top}px`
    bubble.style.left = `${Math.max(0, Math.min(current.left, width - bubble.offsetWidth))}px`
  }

  // 左は URL の始まりにそろえる(カーソルを URL の中で動かしても、吹き出しが動かないように)。
  // URL が折り返して前の行から始まっているときは、行の左端にそろえる
  #position(textarea: HTMLTextAreaElement, urlStart: number, caret: number) {
    const line = textPosition(textarea, caret)
    const start = textPosition(textarea, urlStart)
    return {
      top: textarea.offsetTop + line.top + line.height,
      left: textarea.offsetLeft + (start.top === line.top ? start.left : 0),
    }
  }
}
