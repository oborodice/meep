// マウスが主の端末(PC)か(指で触る端末(スマホ)ではないか)。PC とスマホで振る舞いを変える所は、どれもこれで見分ける
// (書く欄・サインイン画面を開いたときと追加したときに入力欄を選ぶか・プログラムで入力欄を選ぶか(text-field.ts)・
// 画像の保存で共有の画面を開くか)。
// 見た目は、CSS で同じメディアの条件を使って分ける(サイドバーの行・ボタンを指で押しやすい大きさにする等)
export function hasFinePointer(): boolean {
  return matchMedia("(pointer: fine)").matches;
}
