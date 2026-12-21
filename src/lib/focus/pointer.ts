// マウスが主の端末(PC)か(指で触る端末(スマホ)ではないか)。PC とスマホで振る舞いを変える所は、どれもこれで見分ける
// (書く欄・サインイン画面を開いたときと追加したときに入力欄を選ぶか・画像の保存で共有の画面を開くか)
export function hasFinePointer(): boolean {
  return matchMedia("(pointer: fine)").matches;
}
