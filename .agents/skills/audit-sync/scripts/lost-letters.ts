// 離れた画面を開き直した後の中身から、打った文字がいくつ失われたかを数える(leave-while-typing.ts が使う)

// before の後に打った typed のうち、after に残っていない文字の数
export function lostLetters(before: string, typed: string, after: string): number {
  for (let kept = typed.length; kept > 0; kept--)
    if (after === before + typed.slice(0, kept)) return typed.length - kept;
  return typed.length;
}
