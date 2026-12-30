// before の at の位置に当たる、next の中の位置: 前の文字が同じなら同じ位置、後ろの文字が同じならその手前。
// どちらも変わっていれば、頭から同じ数だけ進んだ所(長い本文でも、見ている所から離れないように。そこまで長くなければ、ブラウザが終わりに置く)。
// 絵文字等の途中になるなら、その後ろ
function placeIn(next: string, before: string, at: number): number {
  if (next.startsWith(before.slice(0, at))) return at;
  const after = before.slice(at);
  if (next.endsWith(after)) return next.length - after.length;
  return (next.codePointAt(at - 1) ?? 0) > 0xffff ? at + 1 : at;
}

// 入力欄の本文を、ほかの端末やタブで変わったもの(body)に替える。書いている欄なら、カーソル(選んでいる範囲)を元の文字の所に残す。
// 選んでいない欄のカーソルには触らない(Safari には、置くと欄を選んでしまう版があるため)
export function replaceText(textarea: HTMLTextAreaElement, body: string): void {
  const { value, selectionStart, selectionEnd, selectionDirection } = textarea;
  // 欄の値の改行は、いつも \n になる(API で書いたメモには、\r\n のものがある)。そろえないと、同じ本文でも違うと見て、位置もずれる
  const next = body.replace(/\r\n?/g, "\n");
  // ここで打った本文も、打つたびに渡し直される。そのときは、何もしない
  if (value === next) return;
  textarea.value = next;
  if (document.activeElement !== textarea) return;
  // 範囲は、後ろの文字を先に見る(前に書き足されたものまで選んで、次に打つ文字で消さないように)
  const fromEnd = selectionStart < selectionEnd && next.endsWith(value.slice(selectionStart));
  const place = (at: number) =>
    fromEnd ? next.length - (value.length - at) : placeIn(next, value, at);
  textarea.setSelectionRange(place(selectionStart), place(selectionEnd), selectionDirection);
}
