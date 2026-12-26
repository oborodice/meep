import { and, eq, gt, inArray, lte, ne, notExists, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { HOUR_MS, MINUTE_MS, SECOND_MS } from "#shared/time";
import { signInAttempts } from "../schema";
import { ALL_SOURCES } from "./source-key";

// 総当たり対策。失敗は、送り元ごとと全体の両方で数え、どちらかが上限に達したら止める
// (送り元ごとに止め、他人が外しても持ち主は止まらないようにする。全体では、いくつもの送り元から試されても止める)
// 前の失敗から止める時間以上空いたら、数え直す(止めた後は、止める期限が過ぎたときに数え直すことになる)
export const SOURCE_LIMIT = { failures: 5, ms: 15 * MINUTE_MS };
export const ALL_LIMIT = { failures: 50, ms: HOUR_MS };

// 行ごとの決まり(全体の行なら all、送り元の行なら source)
function perRow(source: number, all: number): SQL {
  return sql`CASE WHEN ${signInAttempts.key} = ${ALL_SOURCES} THEN ${all} ELSE ${source} END`;
}

// パスフレーズを比べる前に、送り元と全体の失敗を1回分ずつ先に数える(枠を取る)。上限に達したら、その場で止める。
// 止めているかの確かめと数えるのを1回の書き込みにする(読んでから書くまでに、同時に送られた分がすり抜けないように)。
// 止めているなら、受け付けるまでの残り(ミリ秒)を返す。枠を取れたら、この枠で止めた行の key と、枠を取る前の全体の最後の失敗の時刻を返す
type TakenAttempt = { lockedKeys: string[]; allLastFailedAt: number };

export async function takeAttempt(
  db: DrizzleD1Database,
  source: string,
  now: number,
): Promise<{ lockRemaining: number } | TakenAttempt> {
  const keys = [ALL_SOURCES, source];
  const period = perRow(SOURCE_LIMIT.ms, ALL_LIMIT.ms);
  // 右辺の値は、どれも書き換える前の値
  const failures = sql`CASE WHEN ${signInAttempts.lastFailedAt} > ${now} - ${period} THEN ${signInAttempts.failures} + 1 ELSE 1 END`;
  const reachesLimit = sql`${failures} >= ${perRow(SOURCE_LIMIT.failures, ALL_LIMIT.failures)}`;
  const [, , before, taken] = await db.batch([
    // SOURCE_LIMIT.ms の間失敗のない送り元の行を消す(行を溜めない。残っていても、次の失敗で数え直す行のため)。
    // 止める期限は最後の失敗から SOURCE_LIMIT.ms なので、こうした行は、止めてもいない
    db
      .delete(signInAttempts)
      .where(
        and(
          ne(signInAttempts.key, ALL_SOURCES),
          lte(signInAttempts.lastFailedAt, now - SOURCE_LIMIT.ms),
        ),
      ),
    // 送り元と全体の行が無ければ入れる(初めての送り元・初めてのサインインのとき)
    db
      .insert(signInAttempts)
      .values(keys.map((key) => ({ key, failures: 0, lastFailedAt: 0, lockedUntil: 0 })))
      .onConflictDoNothing(),
    // 成功したときに戻すため、書き換える前の値を同じ batch で読む(batch は1つのトランザクションなので、間に割り込まれない)
    db
      .select({ lastFailedAt: signInAttempts.lastFailedAt })
      .from(signInAttempts)
      .where(eq(signInAttempts.key, ALL_SOURCES)),
    db
      .update(signInAttempts)
      .set({
        failures,
        lastFailedAt: now,
        lockedUntil: sql`CASE WHEN ${reachesLimit} THEN ${now} + ${period} ELSE ${signInAttempts.lockedUntil} END`,
      })
      .where(
        and(
          inArray(signInAttempts.key, keys),
          notExists(
            db
              .select({ key: signInAttempts.key })
              .from(signInAttempts)
              .where(and(inArray(signInAttempts.key, keys), gt(signInAttempts.lockedUntil, now))),
          ),
        ),
      )
      .returning({ key: signInAttempts.key, lockedUntil: signInAttempts.lockedUntil }),
  ]);
  if (taken.length > 0) {
    return {
      lockedKeys: taken.filter((row) => row.lockedUntil > now).map((row) => row.key),
      allLastFailedAt: before[0]?.lastFailedAt ?? 0,
    };
  }

  const rows = await db
    .select({ lockedUntil: signInAttempts.lockedUntil })
    .from(signInAttempts)
    .where(inArray(signInAttempts.key, keys));
  // 書き込みと読むまでの間に、期限が過ぎていることがある。そのときも 0 にせず、すぐ試し直せる1秒にする
  return { lockRemaining: Math.max(SECOND_MS, ...rows.map((row) => row.lockedUntil - now)) };
}

// 成功したら、取った枠を返す(合っていた試みは、失敗ではないため)。この枠で止めた行は、止めるのもやめる。
// 送り元の失敗は数え直す。全体の失敗は、取った1回分だけ戻す(持ち主がサインインしても、ほかの送り元からの失敗は消さない)
// 最後の失敗の時刻も戻す(枠を取ったときの now のままだと、持ち主がサインインするたびに、前からの失敗が数え直されなくなる)。
// 送り元は数え直すので、失敗のない 0 にする。全体の時刻は、その後にほかの試みが枠を取っていたら(now でなくなっていたら)、そちらの時刻を残す
export async function releaseAttempt(
  db: DrizzleD1Database,
  source: string,
  { lockedKeys, allLastFailedAt }: TakenAttempt,
  now: number,
): Promise<void> {
  await db
    .update(signInAttempts)
    .set({
      failures: sql`CASE WHEN ${signInAttempts.key} = ${ALL_SOURCES} THEN MAX(${signInAttempts.failures} - 1, 0) ELSE 0 END`,
      lastFailedAt: sql`CASE WHEN ${signInAttempts.key} != ${ALL_SOURCES} THEN 0 WHEN ${signInAttempts.lastFailedAt} = ${now} THEN ${allLastFailedAt} ELSE ${signInAttempts.lastFailedAt} END`,
      ...(lockedKeys.length > 0 && {
        lockedUntil: sql`CASE WHEN ${inArray(signInAttempts.key, lockedKeys)} THEN 0 ELSE ${signInAttempts.lockedUntil} END`,
      }),
    })
    .where(inArray(signInAttempts.key, [ALL_SOURCES, source]));
}
