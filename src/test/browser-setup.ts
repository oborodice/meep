// ブラウザのテストの前に読み込む
import { afterEach, beforeAll, beforeEach, onTestFinished } from "vitest";
import { cleanup } from "vitest-browser-svelte";
// アプリと同じ見た目(文字の大きさ・行の高さ・余白)で描き、測る値を本物とそろえる
import "../app.css";
import { applyTheme } from "../lib/theme/theme";
import { FAST_ANIMATIONS, moveMouseAway, setAnimationSpeed } from "./chromium";
import { startFocusGuard, stopFocusGuard } from "./focus-guard";
import { startSvelteWarningGuard, stopSvelteWarningGuard } from "./svelte-warning-guard";
import { resetViewport } from "./viewport";

// 動きを速く再生する。クリックは押す物の動きが止まるまで待つため、動きのたびに待っていた。
// 動きを減らす設定(prefers-reduced-motion)にしないのは、動きがあるときの流れも確かめるため
beforeAll(async () => {
  await setAnimationSpeed(FAST_ANIMATIONS);
});

// 選択がページの頭に落ちたら、失敗にする。片付けで消えた分は数えないよう、片付けより前に確かめる
beforeEach(() => {
  startFocusGuard();
});
afterEach(async () => {
  await stopFocusGuard();
});

// Svelte が警告したら、失敗にする。片付け(このファイルとテストのファイルの afterEach)で出た分も数えるよう、
// 確かめるのは afterEach が全て済んだ後
beforeEach(() => {
  startSvelteWarningGuard();
  onTestFinished(stopSvelteWarningGuard);
});

// 描いた部品は、そのテストの終わりに片付ける。vitest-browser-svelte は次のテストの始めに片付けるが、
// そのときに起きること(選んでいた入力欄から離れる等)が、次のテストで起きたことに数えられてしまうため
afterEach(() => {
  cleanup();
});

// 部品が端末に覚えたもの(テーマ)と、画面に当てたもの(<html> の data-theme と、端末のバーの色)を消す。次のテストに残さないため
afterEach(() => {
  localStorage.clear();
  applyTheme("system");
});

// テストで変えた画面の大きさを、既定に戻す
afterEach(async () => {
  await resetViewport();
});

// マウスを画面の外へ出す(前のテストで乗せた位置を、次のテストに残さない。理由は moveMouseAway)
afterEach(async () => {
  await moveMouseAway();
});
