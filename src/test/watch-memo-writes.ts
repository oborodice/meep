import { onTestFinished } from "vitest";
import type { Memo } from "#shared/memo";

// メモ(id)を端末に書くたびに、書く内容とトランザクションを渡して呼ぶ。
// failImageWrites(shared/test/memos.ts)と一緒に使うときは、後に呼ぶ(先だと、テストが終わった後も、ここで替えた put が残る)。
// vi.spyOn にはしない(failImageWrites と同じ spy になり、その失敗を上書きするため)
export function watchMemoWrites(
  id: string,
  onWrite: (memo: Memo, tx: IDBTransaction) => void,
): void {
  const put = IDBObjectStore.prototype.put;
  onTestFinished(() => void (IDBObjectStore.prototype.put = put));
  IDBObjectStore.prototype.put = function (value, key) {
    if (this.name === "memos" && value.id === id) onWrite(value, this.transaction);
    return put.call(this, value, key);
  };
}
