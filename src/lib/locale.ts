// 画面の言葉の言語。数・日時の書き方(桁区切り・日付の並び)をこれに合わせる。
// 端末の言語の設定には任せない。画面の文言は日本語なのに、英語の端末では日付だけ英語の並びになる等、混ざるため。
// 多言語にするときは、ここではなく、アプリで選んだ言語を渡す形にする
export const LOCALE = "ja-JP";

// 画面に出す数。桁区切りを付ける(例: 1,234)
export function formatNumber(value: number): string {
  return value.toLocaleString(LOCALE);
}
