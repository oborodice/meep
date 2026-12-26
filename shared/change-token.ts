// 印の、保存場所ごとに決まった部分が始まる位置(0 から数える)
export const PLACE_START = 14;

// 印を作った、端末の保存場所を表す部分。この部分が同じ印どうしだけ、前後を比べられる(nextChangeToken)
export function placeOf(token: string): string {
  return token.slice(PLACE_START);
}

// 変更の印(ChangeToken。api.ts)を作る。UUID の形で、前の12桁は、作るたびに増える番号、残りは、端末の保存場所ごとに決まった乱数。
// 残りが同じ印どうしは、文字の順で前後が分かる。サーバは、後の変更を書いた後に遅れて届いた前の変更を、これで見分ける
// (応答を待つのをやめたリクエストは、端末が次の変更を送った後に届くことがある)。
// 端末の ID(devices.id)でなく乱数で見分けるのは、Cookie が別の保存場所に写り、1つの ID を2つの保存場所で使うことがあるため
// (macOS の Safari で「Dock に追加」したとき等)。番号を比べられないものどうしを比べると、書いた変更を捨ててしまう。
// 端末のデータを丸ごと写して、2つの端末で同時に使うと、残りも同じになり、番号の小さい方の変更は、
// 後から届くと書かれない(オフラインで書いたとき・2つの時計がずれているとき等)。
// 番号は時刻(ミリ秒)から取る(保存場所が前の控えに戻っても、その後に書いた変更が、前に送った変更より前とされないように)。
// 時計が戻っても、同じミリ秒のうちに積んでも、前の印(last)より必ず大きくする
export function nextChangeToken(last: string | undefined, now: number): string {
  const lastCount = last ? parseInt(last.slice(0, 13).replace("-", ""), 16) : 0;
  const count = Math.max(now, lastCount + 1)
    .toString(16)
    .padStart(12, "0");
  // 8 は、作り方を自分で決めた UUID の版
  const place = last ? placeOf(last) : `8${crypto.randomUUID().slice(PLACE_START + 1)}`;
  return `${count.slice(0, 8)}-${count.slice(8)}-${place}`;
}
