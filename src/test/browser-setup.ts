// ブラウザのテストの前に読み込む
import { afterEach } from "vitest";
import { cleanup } from "vitest-browser-svelte";
// アプリと同じ見た目(文字の大きさ・行の高さ・余白)で描き、測る値を本物とそろえる
import "../app.css";

// 描いた部品は、そのテストの終わりに片付ける。vitest-browser-svelte は次のテストの始めに片付けるが、
// そのときに起きること(選んでいた入力欄から離れる等)が、次のテストで起きたことに数えられてしまうため
afterEach(() => {
  cleanup();
});
