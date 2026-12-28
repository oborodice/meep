import { onTextStyleChange } from "./text-style";

// textarea の高さを中身に合わせる。
// アプリは box-sizing: border-box で、高さに上下の枠も含まれる。scrollHeight(中身と余白)だけにすると、枠の分だけ中身が隠れるため、枠の分を足す
//
// 中身の高さを測るには、一度高さを外す(auto)。その間、外した分を下の余白にして、ページを短くしない。
// 短くなると、下に少ししか並んでいないとき、ブラウザがスクロールの位置をページの終わりまで戻し、高さを入れ直しても元に戻らない
// (変換の確定は、文字のキーと違い、ブラウザがカーソルの所まで戻さないため、書いている行が画面の外に出たままになる)。
// 前の位置を覚えて戻す方法にしないのは、カードごとに位置を読むと、並べるときにレイアウトの計算が増えるため
export function fitHeight(textarea: HTMLTextAreaElement): void {
  const { style } = textarea;
  style.marginBottom = style.height;
  style.height = "auto";
  const border = textarea.offsetHeight - textarea.clientHeight;
  style.height = `${textarea.scrollHeight + border}px`;
  style.marginBottom = "";
}

// 入力のたびと、文字の間・行の高さが変わったとき(はみ出した分を隠すため、合わせ直さないと中身が隠れる)に、
// 高さを合わせる({@attach autosize} で使う)。
// プログラムから値を変えたときは input が起きないため、呼び出し側で fitHeight を呼ぶ
export function autosize(textarea: HTMLTextAreaElement) {
  // 手で大きさを変えるつまみを消し、高さを合わせ直す一瞬にスクロールバーが出て幅が揺れるのを防ぐ
  textarea.style.resize = "none";
  textarea.style.overflow = "hidden";
  const onInput = () => fitHeight(textarea);
  fitHeight(textarea);
  textarea.addEventListener("input", onInput);
  const stopWatching = onTextStyleChange(onInput);
  return () => {
    textarea.removeEventListener("input", onInput);
    stopWatching();
  };
}
