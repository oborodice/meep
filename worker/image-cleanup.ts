import type { DrizzleD1Database } from "drizzle-orm/d1";
import { isNull } from "drizzle-orm";
import { DAY_MS } from "#shared/time";
import { IMAGE_PREFIX, imageIdOf } from "./app/images";
import { memos } from "./schema";

// 置いてから、この日数がたっても、どのメモにも付いていない画像を消す。
// 画像はメモより先に送るため、置いた直後は、まだどのメモにも付いていない(付くメモが、まだ届いていない)。
// その間に消さないよう、日数を空ける
export const ORPHAN_IMAGE_DAYS = 7;

// R2 で、1回に消せる数の上限
const MAX_DELETE_KEYS = 1000;

// R2 の画像のうち、どのメモ(削除したメモを除く。ゴミ箱のメモは含む)にも付いていない画像を消す。
// 完全に削除した・ゴミ箱の期限が来た・カードで外した・送ったのにメモが届かなかった画像を、ここでまとめて片付ける。
// 定期処理(1日1回)から呼ぶ。now は、定期処理が動くはずだった時刻
export async function purgeOrphanImages(
  db: DrizzleD1Database,
  bucket: R2Bucket,
  now: number,
): Promise<void> {
  const rows = await db.select({ images: memos.images }).from(memos).where(isNull(memos.deletedAt));
  const used = new Set(rows.flatMap(({ images }) => images.map(({ id }) => id)));
  const oldest = now - ORPHAN_IMAGE_DAYS * DAY_MS;

  // 一覧は、何回かに分けて返る(1回に最大1000件)
  const orphans: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: IMAGE_PREFIX, cursor });
    for (const { key, uploaded } of page.objects) {
      if (!used.has(imageIdOf(key)) && uploaded.getTime() <= oldest) orphans.push(key);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);

  for (let i = 0; i < orphans.length; i += MAX_DELETE_KEYS) {
    await bucket.delete(orphans.slice(i, i + MAX_DELETE_KEYS));
  }
}
