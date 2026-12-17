// 文字の扱いで、メモとカテゴリのどちらにも使うもの(画面とサーバで共通)

// 空白・改行だけの文字は空とみなす。メモの本文(memo.ts の isEmptyMemo)と、カテゴリの名前(空白だけの名前は認めない)で使う
export function isBlank(text: string): boolean {
  return text.trim() === "";
}
