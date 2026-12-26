import { and, eq, gt, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { SQLiteInsertValue } from "drizzle-orm/sqlite-core";
import { PLACE_START, placeOf } from "#shared/change-token";
import { categories, memos } from "./schema";
import { currentSeq, withNextSeq } from "./seq";

// 端末と同期するもの(メモ・カテゴリ)の、どちらにも同じ形で使う処理。
// どちらも、変わるたびに番号(seq)を振り、削除しても行を残して削除の印(deleted_at)を付け、差分として端末に伝える
type SyncedTable = typeof memos | typeof categories;

// 端末に返さない列(受け取りの位置は seq で伝える)。trashReceivedAt は、メモにだけある
type ServerOnly = "seq" | "changeTokens" | "trashReceivedAt";

// since より後に変わった行を、番号の順に返す(削除したものも含む)。返す seq は、次に受け取るときの since に使う
export async function changedSince<T extends SyncedTable>(
  db: DrizzleD1Database,
  table: T,
  since: number,
): Promise<{ rows: Omit<T["$inferSelect"], ServerOnly>[]; seq: number }> {
  // 型は、受け取った表の行の形にする(drizzle は、表が決まっていない形からは、行の形を割り出せないため)
  const results = (await db
    .select()
    .from(table)
    .where(gt(table.seq, since))
    .orderBy(table.seq)) as (T["$inferSelect"] & { trashReceivedAt?: number | null })[];
  return {
    rows: results.map(
      ({ seq: _seq, changeTokens: _tokens, trashReceivedAt: _received, ...row }) => row,
    ),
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

// 行を作るか、変えた項目(changes)だけを書き換える。token は、変更の印(ChangeToken)。次の行は書き換えず、中身も変えずに、新しい番号だけを振る。
// - 削除済みの行(生き返らせない。削除を優先する)
// - もう書いた変更の送り直し(応答だけが失われたとき)。書くと、その後のほかの端末の変更を戻してしまうため
// - 後の変更を書いた後に、遅れて届いた前の変更(端末が応答を待つのをやめたリクエスト)。書くと、同じ端末の後の変更を戻してしまうため
// 番号を振り直すと、送った端末は次の受け取りで、削除やほかの端末の変更をもう一度受け取る(振らないと、その端末が受け取った位置より前の
// 変更は、もう届かない。送信待ちのある行は、受け取っても上書きせずに位置だけを進めるため、その端末にだけ古い内容が残る)。
// 返すのは、書き込みと届け直しの組。どちらか片方だけが書き換えるため、同じ番号で withNextSeq に渡す。
// どちらも、書き換えた・届け直した行の deletedAt を返す
export function upsertChange<T extends SyncedTable>(
  db: DrizzleD1Database,
  table: T,
  token: string,
  row: Omit<SQLiteInsertValue<T>, "changeTokens" | "deletedAt" | "seq">,
  changes: Partial<Omit<SQLiteInsertValue<T>, "id" | "changeTokens" | "deletedAt" | "seq">>,
) {
  // 同じ保存場所の印どうしは、文字の順で前後が分かる
  const place = placeOf(token);
  // 型は、受け取った表の行の形にする(TypeScript は、row に印と番号を足すと、表の行の形に戻ると割り出せないため)
  const values = {
    ...row,
    changeTokens: { [place]: token },
    deletedAt: null,
    seq: currentSeq,
  } as SQLiteInsertValue<T>;
  // もう書いた変更か、それより前の変更か。前の版のサーバは、印を端末の ID で引く形で書いたため、引かずに、印そのものを全部見る。
  // 前の版の画面が付けた印は、どれも乱数のため、同じ印のときだけ当てはまる
  const written = sql`SELECT 1 FROM json_each(${table.changeTokens}) WHERE substr(json_each.value, ${PLACE_START + 1}) = ${place} AND json_each.value >= ${token}`;
  return [
    db
      .insert(table)
      .values(values)
      .onConflictDoUpdate({
        target: table.id,
        set: {
          ...changes,
          changeTokens: sql`json_set(COALESCE(${table.changeTokens}, '{}'), ${`$."${place}"`}, ${token})`,
          seq: currentSeq,
        },
        setWhere: and(isNull(table.deletedAt), sql`NOT EXISTS (${written})`),
      })
      .returning({ deletedAt: table.deletedAt }),
    // 今の番号でなければ、上の書き込みは書き換えていない
    db
      .update(table)
      .set({ seq: currentSeq })
      .where(and(eq(table.id, row.id), ne(table.seq, currentSeq)))
      .returning({ deletedAt: table.deletedAt }),
  ] as const;
}
