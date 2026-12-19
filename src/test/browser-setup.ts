// ブラウザのテストの前に読み込む
import { afterEach, beforeAll } from "vitest";
import { cleanup } from "vitest-browser-svelte";
// アプリと同じ見た目(文字の大きさ・行の高さ・余白)で描き、測る値を本物とそろえる
import "../app.css";
import { FAST_ANIMATIONS, moveMouseAway, setAnimationSpeed } from "./chromium";
import { resetViewport } from "./viewport";

// 動き(CSS の animation・transition)を10倍の速さで再生する。クリックは、押す物の動きが止まるまで待つため、
// 確かめの画面を開く等の動きのたびに待ち、テストの時間の多くを占めていた(2026-12-19に測った。全体で16秒から10.6秒)。
// 動きを減らす設定(prefers-reduced-motion)にはしない。動きがあるときの流れ(動きの終わりを待つ処理等)も確かめるため
// 動きの途中を作るテストは、その間だけ等倍に戻す(chromium.ts の normalSpeedAnimations)
beforeAll(async () => {
  await setAnimationSpeed(FAST_ANIMATIONS);
});

// 描いた部品は、そのテストの終わりに片付ける。vitest-browser-svelte は次のテストの始めに片付けるが、
// そのときに起きること(選んでいた入力欄から離れる等)が、次のテストで起きたことに数えられてしまうため
afterEach(() => {
  cleanup();
});

// 部品が端末に覚えたもの(テーマ)と、画面に当てたもの(<html> の data-theme)を消す。次のテストに残さないため
afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

// テストで変えた画面の大きさを、既定に戻す
afterEach(async () => {
  await resetViewport();
});

// マウスを画面の外へ出す(前のテストで乗せた位置を、次のテストに残さない。理由は moveMouseAway)
afterEach(async () => {
  await moveMouseAway();
});
