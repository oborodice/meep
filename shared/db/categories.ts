import type { Category } from "../category";
import { connection, getByIds } from "./connection";
import { settleWrite, writeWithOutbox } from "./outbox";
import { assertReceived } from "./received";
import { dropUnsaved } from "./unsaved";

export function getCategoriesByIds(ids: readonly string[]): Promise<Category[]> {
  return getByIds("categories", ids);
}

export async function getAllCategories(): Promise<Category[]> {
  return (await connection()).getAll("categories");
}

export async function getCategory(id: string): Promise<Category | undefined> {
  return (await connection()).get("categories", id);
}

// 新しいカテゴリを保存し、送信待ちに積む。足してすぐ画面がなくなっても(読み込み直した等)残るように、何も読まずに書き、
// すぐ締め切る(commit)。読むと、返事を待つ間に画面がなくなり、書き込みごと取り消される。
// 新しい ID のため、読んで引き継ぐもの(前の送信待ち)はない(書き終える前に名前を変えて書き直すと、積んだ時刻だけが、その分新しくなる)
function putNewCategory(category: Category): Promise<true | undefined> {
  const queuedAt = Date.now();
  return settleWrite(
    "categories",
    connection().then(async (db) => {
      const tx = db.transaction(["categories", "outbox", "meta"], "readwrite");
      const writes = [
        tx.objectStore("categories").put(category),
        tx.objectStore("outbox").put({
          store: "categories",
          op: "put",
          id: category.id,
          token: crypto.randomUUID(),
          queuedAt,
        }),
        // 書き終える前に名前を変えていれば、その名前を残してある(keepUnsaved)
        dropUnsaved(tx.objectStore("meta"), category.id),
      ];
      tx.commit();
      await Promise.all([...writes, tx.done]);
      return { written: true as const, queued: true };
    }),
  );
}

// カテゴリを保存する。端末になければ、新しいカテゴリ(isNew)のときだけ書く。そうでなければ、ほかのタブや受け取りで
// 消された後のため、何も書かない(書くと消したカテゴリが戻り、まだ送っていない削除も送信待ちから消えて、どの端末でも戻るため)。
// サーバから受け取り終えるまでは、消されたとは限らないため、失敗とする(assertReceived)。
// 返す Promise は、書いた(written)・消された後で何も書かなかった(gone)・失敗した(failed)のどれかで解決する
export async function putCategory(
  category: Category,
  isNew: boolean,
): Promise<"written" | "gone" | "failed"> {
  const written = isNew
    ? await putNewCategory(category)
    : await writeWithOutbox(
        "categories",
        category.id,
        async (categories, { meta }) => {
          const isGone = !(await categories.getKey(category.id));
          if (isGone) await assertReceived(meta, "categories");
          await dropUnsaved(meta, category.id);
          if (isGone) return false;
          await categories.put(category);
          return true;
        },
        (written) => (written ? { store: "categories", op: "put" } : undefined),
      );
  if (written === undefined) return "failed";
  return written ? "written" : "gone";
}

// カテゴリを消す。返す Promise は、書き込み終えたら、書けたかで解決する(失敗しても拒否しない)
export async function deleteCategory(id: string): Promise<boolean> {
  const written = await writeWithOutbox(
    "categories",
    id,
    async (categories, { meta }) => {
      await categories.delete(id);
      await dropUnsaved(meta, id);
      return true;
    },
    () => ({ store: "categories", op: "delete" }),
  );
  return written === true;
}
