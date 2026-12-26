import type { DrizzleD1Database } from "drizzle-orm/d1";
import { and, isNull, lte, sql } from "drizzle-orm";
import { TRASH_DAYS } from "#shared/memo";
import { DAY_MS } from "#shared/time";
import { markDeleted } from "./synced";
import { memos } from "./schema";

// ゴミ箱に入れてから TRASH_DAYS 日たったメモを、完全に削除する(削除の印を付け、ほかの端末へは差分で伝える)。
// 定期処理(cloudflare.config.ts の triggers、1日1回)から呼ぶ。now は、定期処理が動くはずだった時刻。
// 日数は、入れた時刻(trashedAt。画面から入れたなら端末の時計)と、それが届いた時刻の、遅い方から数える。
// 入れた時刻だけで数えると、長くオフラインだった端末で入れたメモが、届いてすぐ、ほかの端末で書き足した分ごと消えるため。
// 届いた時刻だけで数えないのは、外部用の API・カテゴリの削除で入ったときは書かず、前に届いた時刻が残っていることがあるため
// (端末の時計が進んでいれば、その分だけ遅く消える)
export async function purgeExpiredTrash(db: DrizzleD1Database, now: number): Promise<void> {
  // ゴミ箱に入っていなければ null(期限と比べても当てはまらない)
  const countedFrom = sql`MAX(${memos.trashedAt}, COALESCE(${memos.trashReceivedAt}, 0))`;
  const expiredInTrash = lte(countedFrom, now - TRASH_DAYS * DAY_MS);
  const expired = await db
    .select({ id: memos.id })
    .from(memos)
    .where(and(expiredInTrash, isNull(memos.deletedAt)));
  // 選んでから消すまでの間に、ゴミ箱から戻されたメモを消さないよう、消すときにも確かめる
  await markDeleted(
    db,
    memos,
    expired.map(({ id }) => id),
    now,
    expiredInTrash,
  );
}
