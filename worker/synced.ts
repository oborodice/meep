import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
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
// すでに削除済みのもの・サーバにないものには何もしない(同じ削除を何度送っても結果は変わらない)
export async function markDeleted(
  db: DrizzleD1Database,
  table: SyncedTable,
  ids: readonly string[],
  now: number,
): Promise<void> {
  const cleared = table === memos ? { body: "", images: [] } : { name: "" };
  const [first, ...rest] = ids.map((id) =>
    db
      .update(table)
      .set({ ...cleared, deletedAt: now, seq: currentSeq })
      .where(and(eq(table.id, id), isNull(table.deletedAt))),
  );
  if (first) await withNextSeq(db, [first, ...rest]);
}

// 削除済みの行に変更が届いたら(削除を受け取る前の端末が送った等)、中身は変えずに、新しい番号だけを振る。
// 送った端末は、次の受け取りで削除をもう一度受け取り、自分の端末からも消す(番号を振らないと、その端末が受け取った位置より前の削除は、
// もう届かず、消したはずの行がその端末にだけ残り、そこで直しても届かない)。変更の書き込みと並べて、同じ番号で withNextSeq に渡す(どちらか片方だけが書き換えるため)。削除済みでなければ何もしない
export function resendDeletion(db: DrizzleD1Database, table: SyncedTable, id: string) {
  return db
    .update(table)
    .set({ seq: currentSeq })
    .where(and(eq(table.id, id), isNotNull(table.deletedAt)));
}
