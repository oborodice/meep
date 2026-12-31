import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { counters } from "./schema";

// 変更のたびに、番号を1つ増やしてから書き込む(全部で1つのトランザクション)。
// statement の中では、増やした番号を currentSeq で読む。1件ごとに増やすため、まとめて書いても番号は重ならない。
// 変更は、1件ごとに statement を並べた配列で渡す。並べた statement は、同じ番号で書く(どれか1つだけが書き換える組み合わせのため。行の書き込みと、書かなかったときの届け直し等)。
// 結果に statement ごとの型が付くのは、最初の1件だけ(2件目からは any。結果を読むのは、1件だけを書くときのため)
// 名前は memos_seq のままだが、メモとカテゴリで共通に使う(名前を変えると、行の移し替えが要るため)
export const SEQ_COUNTER = "memos_seq";
export const currentSeq = sql`(SELECT ${counters.value} FROM ${counters} WHERE ${counters.name} = ${SEQ_COUNTER})`;

type Change = readonly BatchItem<"sqlite">[];

export function withNextSeq<const First extends Change>(
  db: DrizzleD1Database,
  [first, ...rest]: readonly [First, ...Change[]],
) {
  const bump = () =>
    db
      .update(counters)
      .set({ value: sql`${counters.value} + 1` })
      .where(eq(counters.name, SEQ_COUNTER));
  return db.batch([bump(), ...first, ...rest.flatMap((change) => [bump(), ...change])]);
}
