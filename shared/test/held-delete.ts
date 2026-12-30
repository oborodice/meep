import { vi } from "vitest";

// 次にデータベースを消すとき、ほかの接続(止められたタブ等)が閉じずに待たされるようにする。返す関数で、閉じて消えた(failed なら、失敗した)ことにする。
// 閉じない接続を本物で作らないのは、待たされている間、代わりの IndexedDB が処理を積み続け、終わるのを待てないため
export function holdDelete(): (options?: { failed?: boolean }) => void {
  const request = new IDBOpenDBRequest();
  vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => request);
  return ({ failed = false } = {}) => {
    Object.assign(request, { readyState: "done" });
    if (failed) Object.assign(request, { error: new DOMException("Failed", "UnknownError") });
    request.dispatchEvent(new IDBVersionChangeEvent(failed ? "error" : "success"));
  };
}
