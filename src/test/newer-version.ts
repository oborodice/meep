import { deleteDB, openDB } from "idb";
import { onTestFinished } from "vitest";

// 端末の結合テストで、新しい版がアプリのデータベースを開いたことにする(アプリの接続は譲って閉じる)。
// 消すのでは代わりにならない(サインアウトで消すときは、譲ってもすぐには知らせないため。shared/db/connection.ts)。
// 次のテストで読み込み直したアプリが、今の版で作り直せるように、終わったら消す
export async function openNewerVersion(name: string): Promise<void> {
  onTestFinished(() => deleteDB(name));
  (await openDB(name, 1000)).close();
}
