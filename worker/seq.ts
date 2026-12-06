import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { counters } from "./schema";

// 変更のたびに、番号を1つ増やしてから書き込む(全部で1つのトランザクション)。
// statement の中では、増やした番号を currentSeq で読む。1件ごとに増やすため、まとめて書いても番号は重ならない
// 名前は memos_seq のままだが、メモとカテゴリで共通に使う(名前を変えると、行の移し替えが要るため)
const SEQ_COUNTER = "memos_seq";
export const currentSeq = sql`(SELECT ${counters.value} FROM ${counters} WHERE ${counters.name} = ${SEQ_COUNTER})`;

export function withNextSeq(
  db: DrizzleD1Database,
  [first, ...rest]: readonly [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]],
) {
  const bump = () =>
    db
      .update(counters)
      .set({ value: sql`${counters.value} + 1` })
      .where(eq(counters.name, SEQ_COUNTER));
  return db.batch([bump(), first, ...rest.flatMap((statement) => [bump(), statement])]);
}
