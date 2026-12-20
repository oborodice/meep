import { and, eq, gt, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { SQLiteInsertValue } from "drizzle-orm/sqlite-core";
import { categories, memos } from "./schema";
import { currentSeq, withNextSeq } from "./seq";

// 端末と同期するもの(メモ・カテゴリ)の、どちらにも同じ形で使う処理。
// どちらも、変わるたびに番号(seq)を振り、削除しても行を残して削除の印(deleted_at)を付け、差分として端末に伝える
type SyncedTable = typeof memos | typeof categories;

// since より後に変わった行を、番号の順に返す(削除したものも含む)。返す seq は、次に受け取るときの since に使う。
// 番号は端末に返さない(受け取りの位置は seq で伝える)
export async function changedSince<T extends SyncedTable>(
  db: DrizzleD1Database,
  table: T,
  since: number,
): Promise<{ rows: Omit<T["$inferSelect"], "seq">[]; seq: number }> {
  // 型は、受け取った表の行の形にする(drizzle は、表が決まっていない形からは、行の形を割り出せないため)
  const results = (await db
    .select()
    .from(table)
    .where(gt(table.seq, since))
    .orderBy(table.seq)) as T["$inferSelect"][];
  return {
    rows: results.map(({ seq: _seq, ...row }) => row),
    seq: results.at(-1)?.seq ?? since,
  };
}

// 削除の印(deleted_at)を付けて残し、削除もほかの端末に差分として伝える(論理削除)。1件ずつ別の番号を振る。
// 中身(メモの本文と画像の一覧・カテゴリの名前)は空にする。端末は削除の印の付いた行から ID しか使わず、
// 残すと、消したはずの内容がずっとサーバに残り、新しい端末にも送られ続けるため。
// すでに削除済みのもの・サーバにないもの・条件(where)に合わなくなったものには何もしない(同じ削除を何度送っても結果は変わらない)
export async function markDeleted(
  db: DrizzleD1Database,
  table: SyncedTable,
  ids: readonly string[],
  now: number,
  where?: SQL,
): Promise<void> {
  const [first, ...rest] = ids.map((id) => deletion(db, table, id, now, where));
  if (first) await withNextSeq(db, [first, ...rest]);
}

// markDeleted の1件分。ほかの書き込みと同じ番号で書くときに使う(withNextSeq に渡す)
export function deletion(
  db: DrizzleD1Database,
  table: SyncedTable,
  id: string,
  now: number,
  where?: SQL,
) {
  const cleared = table === memos ? { body: "", images: [] } : { name: "" };
  return db
    .update(table)
    .set({ ...cleared, deletedAt: now, seq: currentSeq })
    .where(and(eq(table.id, id), isNull(table.deletedAt), where));
}

// 行を作るか、変えた項目(changes)だけを書き換える。削除済みの行は生き返らせず、中身も変えずに、新しい番号だけを振る(削除を優先する)。
// 削除済みの行に変更が届くのは、削除を受け取る前の端末が送ったとき等。番号を振り直すと、送った端末は次の受け取りで削除をもう一度受け取り、
// 自分の端末からも消す(振らないと、その端末が受け取った位置より前の削除は、もう届かず、消したはずの行がその端末にだけ残り、そこで直しても届かない)。
// 返すのは、書き込みと削除の届け直しの組。どちらか片方だけが書き換えるため、同じ番号で withNextSeq に渡す。
// 書き込みは、書き換えた・作った行の ID を返す(削除済みなら空)
export function upsertUnlessDeleted<T extends SyncedTable>(
  db: DrizzleD1Database,
  table: T,
  row: Omit<SQLiteInsertValue<T>, "deletedAt" | "seq">,
  changes: Partial<Omit<SQLiteInsertValue<T>, "id" | "deletedAt" | "seq">>,
) {
  // 型は、受け取った表の行の形にする(TypeScript は、row に削除の印と番号を足すと、表の行の形に戻ると割り出せないため)
  const values = { ...row, deletedAt: null, seq: currentSeq } as SQLiteInsertValue<T>;
  return [
    db
      .insert(table)
      .values(values)
      .onConflictDoUpdate({
        target: table.id,
        set: { ...changes, seq: currentSeq },
        setWhere: isNull(table.deletedAt),
      })
      .returning({ id: table.id }),
    db
      .update(table)
      .set({ seq: currentSeq })
      .where(and(eq(table.id, row.id), isNotNull(table.deletedAt))),
  ] as const;
}
