import { openDB, type IDBPDatabase } from "idb";
import { it } from "vitest";
import { getSeq } from "./db";

// アプリの接続を閉じさせるため、ほかのテストと別のファイルにする(閉じた後は、このファイルの中では保存できない)

it("新しい版がデータベースを開こうとしたら、接続を閉じて譲る(新しい版を待たせない)", async () => {
  // アプリの接続を開いておく
  await getSeq("memos");
  const { version } = (await indexedDB.databases()).find(({ name }) => name === "meep") ?? {};
  if (!version) throw new Error("meep database is not opened");

  // 待たされたら、時間切れを待たずに、その場で失敗させる
  const newer = await new Promise<IDBPDatabase>((resolve, reject) => {
    openDB("meep", version + 1, {
      blocked() {
        reject(new Error("The newer version was blocked"));
      },
    }).then(resolve, reject);
  });
  newer.close();
});
