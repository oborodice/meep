import { SECOND_MS } from "#shared/time";

// 続けて2度押したとき(ダブルクリック・ダブルタップ)の2度目が、1度目で動いてきた・開いた別の物に当たったら、なかったことにする
// (消したカードの所に来た隣のカードの「×」・開いた確かめの画面の「完全に削除」・大きく見る画面の外側等)。
// 1度目に押した物がまだそこにあれば、画面が動いたのではなく、人が別の物を押したため、そのまま通す。
// 間にキーボードを使っていれば、続けて2度押したのではないため、そのまま通す。
// 1度目と同じ物を押したとき(「取り消し」の連打・本文の語を選ぶダブルクリック等)も、そのまま通す。
// 同じ物を2度押しても1度だけにしたいボタンは、そのボタンで止める。
// 触れたこと(pointerdown)を伴わないクリック(キーボード・コード・読み上げソフトが出すもの)は見ない

// 下の2つの時間は、監査の手引き(.agents/project/audit/running-the-app.md・.agents/project/audit-bugs.md・.agents/project/criteria/bugs.md)にも書いてある。変えたら、そちらも直す

// 続けて2度押したとみなす時間(1度目を離してから、2度目に触れるまで)。Windows のダブルクリックの既定の間隔に合わせる
export const DOUBLE_PRESS_MS = SECOND_MS / 2;
// 同じ操作のボタンが並び、押すと隣が同じ所に来る物(画像の「×」等)は、続けて押して片付けることもあるため、短くする。
// 画面が変わったのを見てから押すには、早い人でも 200ms ほどかかる。それより早い2度目は、見て押したものではない。
// こちらは、1度目に触れてから2度目に触れるまでで数える(拍子を取って次々に押すとき、押している長さによって止めないように)
export const SERIES_PRESS_MS = SECOND_MS / 5;
// 同じ所を押したとみなす、2度の間のずれ(px)。指で押す大きさ(app.css の touch。44px)より小さくする。
// マウスの端末のボタンやサムネイルの「×」(32px)の隣は、この中に入る。動いていなければ、1度目に押した物がまだそこにあるかで見分ける
export const SAME_PLACE_PX = 40;

type Press = {
  // 触れた物と、クリックの届いた物。触れただけで画面が動くと、クリックは、触れた物と離した所の物を囲む所に届く
  touched: Element;
  on: Element;
  series: string | undefined;
  x: number;
  y: number;
  touchedAt: number;
  releasedAt: number;
};

// 押す物。中のアイコン等を押したときも、それを包むボタンとみなす
function pressedThing(target: Element): Element {
  return target.closest("a, button") ?? target;
}

// 並んだ、同じ操作のボタンの印(data-press-series。使う側が付ける)
function seriesOf(thing: Element): string | undefined {
  return thing instanceof HTMLElement ? thing.dataset.pressSeries : undefined;
}

function isStray(e: PointerEvent, last: Press): boolean {
  const thing = pressedThing(e.target as Element);
  // クリックの届いた物とは比べない(ほかへ届いて何も起きず、触れた物を押し直したときも、通すため)
  if (thing === last.touched) return false;
  const inSeries = last.series !== undefined && seriesOf(thing) === last.series;
  const seen = inSeries
    ? e.timeStamp - last.touchedAt >= SERIES_PRESS_MS
    : e.timeStamp - last.releasedAt >= DOUBLE_PRESS_MS;
  if (seen) return false;
  if (Math.hypot(e.clientX - last.x, e.clientY - last.y) >= SAME_PLACE_PX) return false;
  // 1度目に押した所の中に、別のボタンが出てきたときも、別の物とみなす(カードの空いた所を押して、画像の「×」が出た等)。
  // 触れて画面が動き、クリックが、触れた物と離した所の物を囲む所に届いたときも、これで分かる
  const there = document.elementFromPoint(last.x, last.y);
  return (there && pressedThing(there)) !== last.on;
}

// 見張りを始める(App.svelte)。返したものを呼ぶと、やめる。
// 触れたときに決め、その後の選択の移動(mousedown)とクリックを止める。触れた知らせ(pointerdown)は止めない
// (開いた画像を、すぐ同じ所から払えるように)。どの部品よりも先に受ける(capture)
export function ignoreStrayPresses(): () => void {
  // 通した最後の押し。なかったことにした押しは覚えない(押し続けても、いつまでも止めないように)
  let last: Press | undefined;
  // 今の押し。クリックを受けた・スクロール等に取られたら、なしに戻す(後から来る、触れたことを伴わないクリックを、この押しの続きとみなさないように)
  let current: { stray: boolean; touched: Element; touchedAt: number } | undefined;

  const onpointerdown = (e: PointerEvent) => {
    current = {
      stray: last !== undefined && isStray(e, last),
      touched: pressedThing(e.target as Element),
      touchedAt: e.timeStamp,
    };
  };
  const onpointercancel = () => (current = undefined);
  const onkeydown = () => (last = undefined);
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onmousedown = (e: MouseEvent) => {
    if (current?.stray) stop(e);
  };
  const onclick = (e: MouseEvent) => {
    // キーボード・コードのクリックは、押した回数(detail)が 0
    if (e.detail === 0 || !current) return;
    if (current.stray) {
      stop(e);
    } else {
      const on = pressedThing(e.target as Element);
      last = {
        touched: current.touched,
        on,
        series: seriesOf(on),
        x: e.clientX,
        y: e.clientY,
        touchedAt: current.touchedAt,
        releasedAt: e.timeStamp,
      };
    }
    current = undefined;
  };

  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  window.addEventListener("pointerdown", onpointerdown, options);
  window.addEventListener("pointercancel", onpointercancel, options);
  window.addEventListener("keydown", onkeydown, options);
  window.addEventListener("mousedown", onmousedown, options);
  window.addEventListener("click", onclick, options);
  return () => controller.abort();
}
