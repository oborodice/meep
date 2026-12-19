import type { DrizzleD1Database } from "drizzle-orm/d1";
import { and, asc, isNotNull, isNull, lte } from "drizzle-orm";
import { TRASH_DAYS } from "#shared/memo";
import { DAY_MS } from "#shared/time";
import { markDeleted } from "./synced";
import { memos } from "./schema";

// 1回の定期処理で削除の印を付けるメモの数の上限。無料枠では1回の呼び出しの CPU 時間に上限があり、
// カテゴリを消してまとめてゴミ箱に入れたメモ等が同じ日に一度に期限切れになると、超えて定期処理ごと失敗し、何も消えないまま毎日失敗し続けるため。
// 残りは、次の日の定期処理で消す
export const TRASH_PURGE_LIMIT = 100;

// ゴミ箱に入れてから TRASH_DAYS 日たったメモを、完全に削除する(削除の印を付け、ほかの端末へは差分で伝える)。
// 定期処理(cloudflare.config.ts の triggers、1日1回)から呼ぶ。now は、定期処理が動くはずだった時刻。
// ゴミ箱に入れた時刻は、画面から入れたなら端末の時計で付くため、端末の時計がずれていれば、その分だけ早く・遅く消える
// (外部用の API から入れたなら、サーバの時計で付く)
export async function purgeExpiredTrash(db: DrizzleD1Database, now: number): Promise<void> {
  const expired = await db
    .select({ id: memos.id })
    .from(memos)
    .where(
      and(
        isNotNull(memos.trashedAt),
        lte(memos.trashedAt, now - TRASH_DAYS * DAY_MS),
        isNull(memos.deletedAt),
      ),
    )
    .orderBy(asc(memos.trashedAt), asc(memos.id)) // 古く入れたものから
    .limit(TRASH_PURGE_LIMIT);
  await markDeleted(
    db,
    memos,
    expired.map(({ id }) => id),
    now,
  );
}
