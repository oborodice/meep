// 端末の結合テストの前に読み込む。Node.js にはない IndexedDB を、同じ動きをする代わり(fake-indexeddb)で置く
import "fake-indexeddb/auto";
import { openDB } from "idb";
import { afterEach } from "vitest";

// テストごとに、どのデータベースも中身を空にする(同じファイルのテスト同士で、保存したものが残らないように)。
// データベースそのものは消さない。アプリ(shared/db/connection.ts)が開いたままの接続があり、消すと待たされるため
afterEach(async () => {
  for (const { name } of await indexedDB.databases()) {
    if (!name) continue;
    const db = await openDB(name);
    const stores = [...db.objectStoreNames];
    if (stores.length > 0) {
      const tx = db.transaction(stores, "readwrite");
      await Promise.all([...stores.map((store) => tx.objectStore(store).clear()), tx.done]);
    }
    db.close();
  }
});
