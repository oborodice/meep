import { mount } from "svelte";
import App from "./App.svelte";
import { categories } from "./lib/categories/categories.svelte";
import { memos } from "./lib/memos/memos.svelte";
import { syncStatus } from "./lib/sync/sync-status.svelte";
import { startSync } from "./lib/sync/sync";

// アプリを始める(端末に保存できると分かってから、main.ts が呼ぶ)
export function start(target: HTMLElement) {
  const app = mount(App, { target });

  // 画面は先に出し、保存済みのメモ・カテゴリは読み込めたら足す(開いたらすぐ書けるようにするため)
  const loadFailed = (error: unknown) => {
    console.error(error);
    syncStatus.setLoadFailed();
  };
  void memos.load().catch(loadFailed);
  void categories.load().catch(loadFailed);

  startSync();

  // ブラウザに、端末の保存データ(メモ・送信待ち)を容量が足りないときにも消さないよう頼む。
  // 既に許可されていれば頼まない(ブラウザによっては、頼むたびに確認を出すため)
  void navigator.storage
    .persisted()
    .then((persisted) => persisted || navigator.storage.persist())
    .catch(console.error);

  return app;
}
