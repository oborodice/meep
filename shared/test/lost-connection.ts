// 端末の結合テストで、ブラウザがアプリの接続を閉じたことにする
import { forceCloseDatabase } from "fake-indexeddb";
import { vi } from "vitest";

// アプリの今の接続。use は、アプリに端末を1度読ませる処理(使われた接続を受け取る)
export async function connectionUsedBy(use: () => Promise<unknown>): Promise<IDBDatabase> {
  const spy = vi.spyOn(IDBDatabase.prototype, "transaction");
  await use();
  const [connection] = spy.mock.contexts;
  spy.mockRestore();
  return connection as IDBDatabase;
}

// 接続を閉じ、閉じたことがアプリに伝わるまで待つ。データは残る
export async function closeByBrowser(connection: IDBDatabase): Promise<void> {
  const closed = new Promise((resolve) => connection.addEventListener("close", resolve));
  // 型が、接続ではなく、そのクラスになっているため
  forceCloseDatabase(connection as unknown as Parameters<typeof forceCloseDatabase>[0]);
  await closed;
}

// アプリの今の接続(use で受け取る)を閉じる
export async function loseConnection(use: () => Promise<unknown>): Promise<void> {
  await closeByBrowser(await connectionUsedBy(use));
}
