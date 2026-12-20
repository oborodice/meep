// キーが変換(IME)のためのものか。Safari(WebKit)は、変換を終える Enter・Esc の keydown より先に compositionend を出すため、
// そのキーでは isComposing が false になる。代わりに、変換中のキーに付く keyCode 229 で見分ける
// (keyCode は古い書き方とされているが、ほかにこのキーを見分ける方法がない)
export function isImeKey(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}
