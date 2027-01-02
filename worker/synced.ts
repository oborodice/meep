import { and, eq, gt, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { SQLiteInsertValue } from "drizzle-orm/sqlite-core";
import { categories, memos } from "./schema";
import { currentSeq, withNextSeq } from "./seq";

// 端末と同期するもの(メモ・カテゴリ)の、どちらにも同じ形で使う処理。
// どちらも、変わるたびに番号(seq)を振り、削除しても行を残して削除の印(deleted_at)を付け、差分として端末に伝える
type SyncedTable = typeof memos | typeof categories;

// 端末に返さない列(受け取りの位置は seq で伝える)。trashReceivedAt は、メモにだけある
type ServerOnly = "seq" | "changeTokens" | "trashReceivedAt";

// since より後に変わった行を、番号の順に読む(削除したものも含む)。ほかの表と1度に読めるように、読む文のまま返す。読んだ行は toChanges に渡す。
// 送った端末自身の変更も除かない。その行には、ほかの端末が変えた項目も入っている。端末は、送信待ちのある行を受け取っても、
// 上書きせずに位置だけを進めるため(shared/db/received.ts)、除くと、その項目がもう届かない。
// limit を渡すと、番号の小さい方からその数までにする(続きは、toChanges の返す seq を since にして受け取れる)
export function changedSince<T extends SyncedTable>(
  db: DrizzleD1Database,
  table: T,
  since: number,
  limit = -1, // 負の数なら、上限なし
) {
  return db.select().from(table).where(gt(table.seq, since)).orderBy(table.seq).limit(limit);
}

// changedSince で読んだ行を、端末に返す形にする。返す seq は、次に受け取るときの since に使う(変わった行がなければ、読んだときの since のまま)
export function toChanges<Row extends { seq: number; changeTokens: unknown }>(
  results: (Row & { trashReceivedAt?: number | null })[],
  since: number,
): { rows: Omit<Row, ServerOnly>[]; seq: number } {
  return {
    rows: results.map(
      ({ seq: _seq, changeTokens: _tokens, trashReceivedAt: _received, ...row }) => row,
    ),
    seq: results.at(-1)?.seq ?? since,
  };
}

// 削除するときに、空にする列はその値、残す列は undefined(Drizzle は、undefined の列を書き換えない)。
// 表に足した列を書き忘れると、消したはずの内容がサーバに残るため、足りなければ型チェックが止まるように、全部の列を書く
// (どの行にも同じように書く id・deletedAt・seq は除く。deletion)
type OnDelete<Row> = { [K in Exclude<keyof Row, "id" | "deletedAt" | "seq">]: Row[K] | undefined };
const MEMO_ON_DELETE: OnDelete<typeof memos.$inferSelect> = {
  body: "",
  images: [],
  createdAt: undefined,
  updatedAt: undefined,
  trashedAt: undefined,
  trashReceivedAt: undefined,
  categoryId: undefined,
  changeTokens: undefined,
};
const CATEGORY_ON_DELETE: OnDelete<typeof categories.$inferSelect> = {
  name: "",
  position: undefined,
  createdAt: undefined,
  updatedAt: undefined,
  changeTokens: undefined,
};

// 削除の印(deleted_at)を付けて残し、削除もほかの端末に差分として伝える(論理削除)。1件ずつ別の番号を振る。
// 中身(どの列かは MEMO_ON_DELETE・CATEGORY_ON_DELETE)は空にする。端末は削除の印の付いた行から ID しか使わず、
// 残すと、消したはずの内容がずっとサーバに残り、新しい端末にも送られ続けるため。
// サーバにないものは、削除の印だけの行を作る。端末は、作る変更の応答を待つのをやめて、削除を送ることがある。
// 印がないと、その後に届いた作る変更で、消したものが戻るため。
// すでに削除済みのもの・条件(where)に合わなくなったものには何もしない(同じ削除を何度送っても結果は変わらない)
export async function markDeleted(
  db: DrizzleD1Database,
  table: SyncedTable,
  ids: readonly string[],
  now: number,
  where?: SQL,
): Promise<void> {
  const [first, ...rest] = ids.map((id) => [deletion(db, table, id, now, where)]);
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
  const onDelete = table === memos ? MEMO_ON_DELETE : CATEGORY_ON_DELETE;
  const marked = { ...onDelete, deletedAt: now, seq: currentSeq };
  // サーバにないときに作る行。端末は、削除の印の付いた行から ID しか使わないため、時刻と並び順は、列を埋めるだけの値にする
  // (marked では、残す列として undefined のため、row を後に重ねる)
  const times = { createdAt: now, updatedAt: now };
  const row = table === memos ? times : { ...times, position: 0 };
  return db
    .insert(table)
    .values({ ...marked, id, ...row })
    .onConflictDoUpdate({
      target: table.id,
      set: marked,
      setWhere: and(isNull(table.deletedAt), where),
    });
}

// どの端末(deviceId)の、どの変更(token。ChangeToken の印)か
type ChangeSource = { deviceId: string; token: string };

// 行を作るか、変えた項目(changes)だけを書き換える。次の行は書き換えず、中身も変えずに、新しい番号だけを振る。
// - 削除済みの行(生き返らせない。削除を優先する)
// - もう書いた変更の送り直し(応答だけが失われたとき。間にサインインし直して、deviceId が変わっていても)。
//   書くと、その後のほかの端末の変更を戻してしまうため
// 番号を振り直すと、送った端末は次の受け取りで、削除やほかの端末の変更をもう一度受け取る(振らないと、その端末が受け取った位置より前の
// 変更は、もう届かず、その端末にだけ古い内容が残る。changedSince)。
// 返すのは、書き込みと届け直しの組。どちらか片方だけが書き換えるため、同じ番号で withNextSeq に渡す。
// どちらも、書き換えた・届け直した行の deletedAt を返す
export function upsertChange<T extends SyncedTable>(
  db: DrizzleD1Database,
  table: T,
  { deviceId, token }: ChangeSource,
  row: Omit<SQLiteInsertValue<T>, "changeTokens" | "deletedAt" | "seq">,
  changes: Partial<Omit<SQLiteInsertValue<T>, "id" | "changeTokens" | "deletedAt" | "seq">>,
) {
  // 型は、受け取った表の行の形にする(TypeScript は、row に印と番号を足すと、表の行の形に戻ると割り出せないため)
  const values = {
    ...row,
    changeTokens: { [deviceId]: token },
    deletedAt: null,
    seq: currentSeq,
  } as SQLiteInsertValue<T>;
  const tokenPath = `$."${deviceId}"`;
  return [
    db
      .insert(table)
      .values(values)
      .onConflictDoUpdate({
        target: table.id,
        set: {
          ...changes,
          changeTokens: sql`json_set(COALESCE(${table.changeTokens}, '{}'), ${tokenPath}, ${token})`,
          seq: currentSeq,
        },
        setWhere: and(
          isNull(table.deletedAt),
          sql`NOT EXISTS (SELECT 1 FROM json_each(${table.changeTokens}) WHERE json_each.value = ${token})`,
        ),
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
