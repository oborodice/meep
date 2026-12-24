// 端末とサーバが今持っているものを読み出す。使い方は ../trying-out.md
import type { Page } from "playwright";
import { BUILD_HEADER } from "../../audit/scripts/app.ts";
import { BUILD } from "../../audit/scripts/prepare.ts";
import type { Held } from "./agreement.ts";

type Stored = Held & { outbox: unknown[]; images: IDBValidKey[]; seqs: number[] };

// 端末に保存されているもの。画像は、中身を除いて ID と大きさだけ。
// データベースがなければ null(ないものを開くと、空のものができてしまうため、先に見る)。
// サインアウトした後は、画面が作り直しているため、null でなく空のものになる。
// 名前と入れ物は shared/db.ts と同じ(あちらは、画面の中で動く関数からは読み込めないため、書き写す)
export const stored = (tab: Page): Promise<Stored | null> =>
  tab.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", () => reject(request.error));
      });
    if (!(await indexedDB.databases()).some(({ name }) => name === "meep")) return null;
    const db = await done(indexedDB.open("meep"));
    const store = (name: string) => db.transaction(name).objectStore(name);
    const result = {
      memos: await done(store("memos").getAll()),
      categories: await done(store("categories").getAll()),
      outbox: await done(store("outbox").getAll()),
      images: await done(store("images").getAllKeys()),
      seqs: await done(store("meta").getAll()),
    };
    db.close();
    return result;
  });

// サーバにあるもの(削除の印だけの行も)。サーバが断ったら投げる。build は、今動いているサーバのビルドの名前
export const onServer = (tab: Page, build = BUILD): Promise<Held> =>
  tab.evaluate(
    async ([header, build]) => {
      const get = async (path: "memos" | "categories") => {
        const response = await fetch(`/api/app/${path}?since=0`, { headers: { [header]: build } });
        if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
        return (await response.json())[path];
      };
      return { memos: await get("memos"), categories: await get("categories") };
    },
    [BUILD_HEADER, build],
  );
