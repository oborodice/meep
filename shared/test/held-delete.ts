import { vi } from "vitest";

// 次にデータベースを消すとき、ほかの接続(止められたタブ等)が閉じずに待たされるようにする。返す関数で、閉じて消えたことにする。
// 閉じない接続を本物で作らないのは、待たされている間、代わりの IndexedDB が処理を積み続け、終わるのを待てないため
export function holdDelete(): () => void {
  const request = new IDBOpenDBRequest();
  vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => request);
  return () => {
    Object.assign(request, { readyState: "done" });
    request.dispatchEvent(new IDBVersionChangeEvent("success"));
  };
}
