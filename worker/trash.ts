import type { DrizzleD1Database } from "drizzle-orm/d1";
import { and, isNotNull, isNull, lte } from "drizzle-orm";
import { TRASH_DAYS } from "#shared/memo";
import { DAY_MS } from "#shared/time";
import { markDeleted } from "./synced";
import { memos } from "./schema";

// ゴミ箱に入れてから TRASH_DAYS 日たったメモを、完全に削除する(削除の印を付け、ほかの端末へは差分で伝える)。
// 定期処理(cloudflare.config.ts の triggers、1日1回)から呼ぶ。now は、定期処理が動くはずだった時刻。
// ゴミ箱に入れた時刻は、画面から入れたなら端末の時計で付くため、端末の時計がずれていれば、その分だけ早く・遅く消える
// (外部用の API から入れたなら、サーバの時計で付く)
export async function purgeExpiredTrash(db: DrizzleD1Database, now: number): Promise<void> {
  const expiredInTrash = and(
    isNotNull(memos.trashedAt),
    lte(memos.trashedAt, now - TRASH_DAYS * DAY_MS),
  );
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
