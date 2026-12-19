// 最後の操作が、マウス・指で押したものか(キーではないか)。画面を移ったときに書く欄を選ぶかを、これで決める(App.svelte)。
// 受けた部品が知らせを止めても分かるよう、先に受ける(capture)
let pointer = false;
document.addEventListener("pointerdown", () => (pointer = true), true);
document.addEventListener("keydown", () => (pointer = false), true);

export function lastInputWasPointer(): boolean {
  return pointer;
}
