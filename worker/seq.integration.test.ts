import { env } from "cloudflare:workers";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";
import { counters } from "./schema";
import { currentSeq, withNextSeq } from "./seq";

// 本物の D1 で、変更の番号の振り方を確かめる。番号の行(memos_seq)は、マイグレーションで入っている

const db = drizzle(env.DB);

// 今の番号
async function seq(): Promise<number> {
  const [row] = await db
    .select({ value: counters.value })
    .from(counters)
    .where(eq(counters.name, "memos_seq"));
  return row.value;
}

// 書き込みの中で、その時点の番号を読む(書き込みの代わり)
const readSeq = () => db.select({ seq: currentSeq }).from(counters).limit(1);

describe("withNextSeq", () => {
  it("書き込みの前に番号を1つ増やし、書き込みの中では増やした番号を読める", async () => {
    const before = await seq();
    const results = await withNextSeq(db, [[readSeq()]]);
    expect(results[1]).toEqual([{ seq: before + 1 }]);
    expect(await seq()).toBe(before + 1);
  });

  it("まとめて書くと、1件ごとに番号を増やし、番号は重ならない", async () => {
    const before = await seq();
    const results = await withNextSeq(db, [[readSeq()], [readSeq()], [readSeq()]]);
    // 増やす → 読む、を繰り返すため、読んだ結果は1つおき
    expect([results[1], results[3], results[5]]).toEqual([
      [{ seq: before + 1 }],
      [{ seq: before + 2 }],
      [{ seq: before + 3 }],
    ]);
    expect(await seq()).toBe(before + 3);
  });

  it("並べて渡した書き込みは、1件の変更として、同じ番号で書く", async () => {
    const before = await seq();
    const results = await withNextSeq(db, [
      [readSeq(), readSeq()],
      [readSeq(), readSeq()],
    ]);
    expect([results[1], results[2], results[4], results[5]]).toEqual([
      [{ seq: before + 1 }],
      [{ seq: before + 1 }],
      [{ seq: before + 2 }],
      [{ seq: before + 2 }],
    ]);
    expect(await seq()).toBe(before + 2);
  });

  it("どれかの書き込みが失敗したら、番号も増やさない(全部で1つのトランザクション)", async () => {
    const before = await seq();
    await expect(
      withNextSeq(db, [[readSeq()], [db.run(sql`INSERT INTO no_such_table VALUES (1)`)]]),
    ).rejects.toThrow();
    expect(await seq()).toBe(before);
  });
});
