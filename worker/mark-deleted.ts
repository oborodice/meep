import { and, eq, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { memos } from "./schema";
import { currentSeq, withNextSeq } from "./seq";

// メモに削除の印(deleted_at)を付けて残し、削除もほかの端末に差分として伝える(論理削除)。
// すでに削除済みのメモ・サーバーにないメモには何もしない(同じ削除を何度送っても結果は変わらない)。
// 画面用の API の削除(app/memos.ts)と、ゴミ箱の期限切れ(trash.ts)で使う
export async function markDeleted(
  db: DrizzleD1Database,
  ids: readonly string[],
  now: number,
): Promise<void> {
  const [first, ...rest] = ids.map((id) =>
    db
      .update(memos)
      .set({ deletedAt: now, seq: currentSeq })
      .where(and(eq(memos.id, id), isNull(memos.deletedAt))),
  );
  if (first) await withNextSeq(db, [first, ...rest]);
}
