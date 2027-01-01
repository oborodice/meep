// 端末とサーバが今持っているものを、画面を通さずに読み書きする。使い方は .agents/project/audit/running-the-app.md。
// 端末のデータベースの名前と入れ物は shared/db/connection.ts と同じ(あちらは、画面の中で動く関数からは読み込めないため、書き写す)
import type { Page } from "playwright";
import { BUILD_HEADER } from "./app.ts";
import { BUILD } from "./prepare.ts";

export type Row = { id: string; deletedAt?: number | null };
type Memo = Row & { body: string; createdAt: number; trashedAt: number | null };
// 端末かサーバが持っているもの
export type Held = { memos: Memo[]; categories: Row[] };
// 端末に入れるメモ。項目は shared/memo.ts の Memo と同じで、値は D1 の行のもの
type MemoToStore = Record<
  "id" | "body" | "createdAt" | "updatedAt" | "trashedAt" | "categoryId",
  string | number | null
> & { images: unknown };
type Stored = Held & {
  outbox: unknown[];
  images: IDBValidKey[];
  seqs: number[];
  drafts: unknown[];
  unsaved: unknown[];
};

// 端末に保存されているもの。画像は、中身を除いて ID と大きさだけ。
// データベースがなければ null(ないものを開くと、空のものができてしまうため、先に見る)。
// サインアウトした後は、画面が作り直しているため、null でなく空のものになる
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
    // 受け取った番号(memosSeq・categoriesSeq)と、初めての受け取りの途中の印(memosMore)と、書く欄の書きかけと、
    // 保存し終えたと分かっていない文字が、同じ入れ物に入っている
    // (間に書かれて、鍵と中身がずれないように、1つのトランザクションで読む)
    const metaStore = store("meta");
    const [metaKeys, meta] = await Promise.all([
      done(metaStore.getAllKeys()),
      done<unknown[]>(metaStore.getAll()),
    ]);
    const result = {
      memos: await done(store("memos").getAll()),
      categories: await done(store("categories").getAll()),
      outbox: await done(store("outbox").getAll()),
      images: await done(store("images").getAllKeys()),
      seqs: meta.filter((_, i) => String(metaKeys[i]).endsWith("Seq")) as number[],
      drafts: meta.filter((_, i) => String(metaKeys[i]).startsWith("draft:")),
      unsaved: meta.filter((_, i) => String(metaKeys[i]).startsWith("unsaved:")),
    };
    db.close();
    return result;
  });

// 端末が、サーバの seq 番までの変更を保存し終えるまで待つ
export const untilStored = (tab: Page, seq: number) =>
  tab.evaluate(async (seq) => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await done(indexedDB.open("meep"));
    const storedSeq = () =>
      done<number | undefined>(db.transaction("meta").objectStore("meta").get("memosSeq"));
    while (((await storedSeq()) ?? 0) < seq) await new Promise((next) => setTimeout(next, 50));
    db.close();
  }, seq);

// 端末に、サーバの seq 番までに受け取ったメモとして入れる。アプリは、読み直してから、続きだけを受け取る
export const putMemos = (tab: Page, memos: MemoToStore[], seq: number) =>
  tab.evaluate(
    ({ memos, seq }) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open("meep");
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const db = opening.result;
          const tx = db.transaction(["memos", "meta"], "readwrite");
          for (const memo of memos) tx.objectStore("memos").put(memo);
          tx.objectStore("meta").put(seq, "memosSeq");
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
    { memos, seq },
  );

// サーバにあるもの(削除の印だけの行も)。サーバが断ったら投げる。build は、今動いているサーバのビルドの名前
export const onServer = (tab: Page, build = BUILD): Promise<Held> =>
  tab.evaluate(
    async ([header, build]) => {
      const held: Held = { memos: [], categories: [] };
      // 続きがあれば(more)、最後まで読む
      for (let categoriesSince = 0, memosSince = 0, more = true; more;) {
        const response = await fetch(
          `/api/app/changes?categoriesSince=${categoriesSince}&memosSince=${memosSince}`,
          { headers: { [header]: build } },
        );
        if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
        const page = await response.json();
        held.memos.push(...page.memos);
        held.categories.push(...page.categories);
        ({ categoriesSeq: categoriesSince, memosSeq: memosSince, more } = page);
      }
      return held;
    },
    [BUILD_HEADER, build],
  );
