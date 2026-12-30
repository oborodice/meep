import type { DrizzleD1Database } from "drizzle-orm/d1";
import { isNull } from "drizzle-orm";
import { DAY_MS } from "#shared/time";
import { IMAGE_PREFIX, imageIdOf, ORPHAN_RECORD_KEY } from "./image-keys";
import { memos } from "./schema";

// どのメモにも付いていないと分かってから、この日数がたった画像を消す。日数を空ける理由は2つ:
// - D1 を前の時点に戻す(Time Travel。無料枠では7日前まで)と、消えたメモが戻る。その画像も残っているように
// - 画像はメモより先に送るため、置いた直後は、付くメモがまだ届いていない
// 定期処理の間(1日)に、メモに付いてまた外れた画像は、付いたことに気づかず、前に分かった時刻から数え続ける
// 日数を変えたら、完全に削除する前の確かめの文(src/lib/memos/card/TrashCard.svelte の「約1週間」)も合わせる
export const ORPHAN_IMAGE_DAYS = 7;

// どのメモにも付いていない画像の ID と、定期処理が初めてそうと分かった時刻
type OrphanRecord = Record<string, number>;

// R2 で、1回に消せる数の上限
const MAX_DELETE_KEYS = 1000;

// R2 の画像のうち、どのメモ(削除したメモを除く。ゴミ箱のメモは含む)にも付いていないまま、日数がたった画像を消す。
// 完全に削除した・ゴミ箱の期限が来た・カードで外した・送ったのにメモが届かなかった画像を、ここでまとめて片付ける。
// 定期処理(1日1回)から呼ぶ。now は、定期処理が動くはずだった時刻
export async function purgeOrphanImages(
  db: DrizzleD1Database,
  bucket: R2Bucket,
  now: number,
): Promise<void> {
  const keys = await imageKeys(bucket);
  const recorded = await readRecord(bucket);
  // 一覧と記録を読んでいる間に、古い画像をメモに付け直す変更が届いているかもしれないため、消す直前に読む
  const used = await usedImageIds(db);

  // 記録は毎回作り直す。メモに付いた画像・もうない画像は、ここで記録から外れる
  const orphans: OrphanRecord = {};
  const expired: string[] = [];
  for (const key of keys) {
    const id = imageIdOf(key);
    if (used.has(id)) continue;
    const since = recorded[id] ?? now;
    if (since <= now - ORPHAN_IMAGE_DAYS * DAY_MS) expired.push(key);
    else orphans[id] = since;
  }

  for (let i = 0; i < expired.length; i += MAX_DELETE_KEYS) {
    await bucket.delete(expired.slice(i, i + MAX_DELETE_KEYS));
  }
  // 消し終えてから書く(先に書くと、消すのに失敗した画像を、次の回でまた初めから数えてしまう)
  await bucket.put(ORPHAN_RECORD_KEY, JSON.stringify(orphans));
}

// 置いてある画像(大きい画像とサムネイル)の、R2 での場所を全部返す。一覧は、何回かに分けて返る(1回に最大1000件)
async function imageKeys(bucket: R2Bucket): Promise<string[]> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: IMAGE_PREFIX, cursor });
    keys.push(...page.objects.map(({ key }) => key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

async function readRecord(bucket: R2Bucket): Promise<OrphanRecord> {
  const record = await bucket.get(ORPHAN_RECORD_KEY);
  return record ? await record.json<OrphanRecord>() : {};
}

// どれかのメモ(削除したメモを除く。ゴミ箱のメモは含む)に付いている画像の ID
async function usedImageIds(db: DrizzleD1Database): Promise<Set<string>> {
  const rows = await db.select({ images: memos.images }).from(memos).where(isNull(memos.deletedAt));
  return new Set(rows.flatMap(({ images }) => images.map(({ id }) => id)));
}
