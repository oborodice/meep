// 押しても、選択(フォーカス)を今の場所に残す(onpointerdown に渡す)。入力欄のそばのボタン・リンクと、書いている間に押す知らせのボタン(ClosableNotice.svelte・UndoNotice.svelte。続けて打てるように)で使う。
// 押した瞬間に入力欄から離れると、入力欄を選んでいる間だけ出すもの(リンクの吹き出し・カードの画像の操作)が消え、押せなくなるため。
// iPhone の Safari はボタンを押しても選択が移らず、入力欄から離れたとだけ知らせると聞いているため(確かめていない)、どの端末でも同じように残す
// (書く欄の「追加」と、その列の空いた所だけは、押せない間の PC で、書く欄を選んでいるときに限る。MemoForm.svelte)
export function keepFocus(e: PointerEvent): void {
  e.preventDefault();
}
