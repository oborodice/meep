import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";
import { categories } from "./lib/categories/categories.svelte";
import { memos } from "./lib/memos/memos.svelte";
import { startSync } from "./lib/sync/sync";

const app = mount(App, {
  target: document.getElementById("app")!,
});

// 画面は先に出し、保存済みのメモ・カテゴリは読み込めたら足す(開いたらすぐ書けるようにするため)
void memos.load().catch(console.error);
void categories.load().catch(console.error);

startSync();

// ブラウザに、端末の保存データ(メモ・送信待ち)を容量が足りないときにも消さないよう頼む。
// 既に許可されていれば頼まない(ブラウザによっては、頼むたびに確認を出すため)
void navigator.storage
  .persisted()
  .then((persisted) => persisted || navigator.storage.persist())
  .catch(console.error);

export default app;
