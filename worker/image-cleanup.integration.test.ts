import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { beforeAll, describe, expect, it } from "vitest";
import { TRASH_DAYS } from "#shared/memo";
import { memoImage } from "#shared/test/memo";
import { DAY_MS } from "#shared/time";
import { ORPHAN_IMAGE_DAYS, purgeOrphanImages } from "./image-cleanup";
import { imageKey } from "./image-keys";
import worker from "./index";
import { signIn, newId } from "./test/api";
import { upload } from "./test/images";
import { save, remove } from "./test/memos";

beforeAll(signIn);

const KINDS = ["large", "thumb"] as const;

// 両方とも残っているか(片方だけ残ることはない前提で、両方を見る)
async function stored(id: string): Promise<boolean[]> {
  return Promise.all(
    KINDS.map(async (kind) => (await env.IMAGES.head(imageKey(id, kind))) !== null),
  );
}

// 置いた時刻(R2 が付ける。テストでは今の時刻)。大きい画像とサムネイルで少し違うため、
// 既定は遅い方(両方とも日数がたったと言えるように)。早い方は pick に Math.min を渡す
async function uploadedAt(id: string, pick = Math.max): Promise<number> {
  const times = await Promise.all(
    KINDS.map(async (kind) => (await env.IMAGES.head(imageKey(id, kind)))!.uploaded.getTime()),
  );
  return pick(...times);
}

// 置いてから、日数が十分にたったものとして掃除する
async function purgeLater(id: string, days = ORPHAN_IMAGE_DAYS): Promise<void> {
  await purgeOrphanImages(drizzle(env.DB), env.IMAGES, (await uploadedAt(id)) + days * DAY_MS);
}

describe("どのメモにも付いていない画像を消す", () => {
  it("どのメモにも付いていない画像は、大きい画像もサムネイルも消す(ちょうど日数がたったものも消す)", async () => {
    const id = newId();
    await upload(id);
    await purgeLater(id);
    expect(await stored(id)).toEqual([false, false]);
  });

  it("置いてから日数がたっていなければ、付いていなくても残す(付くメモが、まだ届いていないかもしれないため)", async () => {
    const id = newId();
    await upload(id);
    await purgeOrphanImages(
      drizzle(env.DB),
      env.IMAGES,
      (await uploadedAt(id, Math.min)) + ORPHAN_IMAGE_DAYS * DAY_MS - 1,
    );
    expect(await stored(id)).toEqual([true, true]);
  });

  it("メモに付いている画像は残す。ゴミ箱のメモに付いている画像も残す(戻せるように)", async () => {
    const [kept, trashed] = [newId(), newId()];
    await upload(kept);
    await upload(trashed);
    await save(newId(), "本文", { images: [memoImage(kept)] });
    await save(newId(), "本文", { images: [memoImage(trashed)], trashedAt: 1 });
    await purgeLater(kept, 100);
    expect(await stored(kept)).toEqual([true, true]);
    expect(await stored(trashed)).toEqual([true, true]);
  });

  it("削除したメモに付いていた画像・メモから外した画像は消す", async () => {
    const [deleted, removed, left] = [newId(), newId(), newId()];
    for (const id of [deleted, removed, left]) await upload(id);
    const deletedMemo = newId();
    await save(deletedMemo, "本文", { images: [memoImage(deleted)] });
    await remove(deletedMemo);
    const memo = newId();
    await save(memo, "本文", { images: [memoImage(removed), memoImage(left)] });
    await save(memo, "本文", { images: [memoImage(left)] });

    await purgeLater(deleted, 100);
    expect(await stored(deleted)).toEqual([false, false]);
    expect(await stored(removed)).toEqual([false, false]);
    expect(await stored(left)).toEqual([true, true]);
  });

  it("大きい画像だけが残っている画像(送っている途中で止まった)も消す", async () => {
    const id = newId();
    await env.IMAGES.put(imageKey(id, "large"), "x");
    await purgeOrphanImages(
      drizzle(env.DB),
      env.IMAGES,
      (await env.IMAGES.head(imageKey(id, "large")))!.uploaded.getTime() +
        ORPHAN_IMAGE_DAYS * DAY_MS,
    );
    expect(await stored(id)).toEqual([false, false]);
  });

  it("一覧を読んでいる間にメモに付け直された画像は、消さない", async () => {
    const id = newId();
    await upload(id);
    const bucket = {
      async list(options: R2ListOptions) {
        await save(newId(), "本文", { images: [memoImage(id)] });
        return env.IMAGES.list(options);
      },
      delete: (keys: string[]) => env.IMAGES.delete(keys),
    } as unknown as R2Bucket;
    await purgeOrphanImages(drizzle(env.DB), bucket, (await uploadedAt(id)) + 100 * DAY_MS);
    expect(await stored(id)).toEqual([true, true]);
  });

  it("画像の置き場所の外にあるものには触れない", async () => {
    const id = newId();
    await upload(id);
    await env.IMAGES.put(`other/${id}`, "x");
    // 外のものも、日数が十分にたったことにする
    await purgeLater(id, 100);
    expect(await env.IMAGES.head(`other/${id}`)).not.toBeNull();
  });
});

describe("定期処理", () => {
  it("ゴミ箱の期限切れを消した後で、その画像も同じ回で消す", async () => {
    const [id, memo] = [newId(), newId()];
    await upload(id);
    const now = (await uploadedAt(id)) + 40 * DAY_MS;
    await save(memo, "本文", {
      images: [memoImage(id)],
      trashedAt: now - (TRASH_DAYS + 1) * DAY_MS,
    });
    await worker.scheduled(createScheduledController({ scheduledTime: now }), env);
    expect(await stored(id)).toEqual([false, false]);
  });

  it("ゴミ箱の期限切れを消せなくても、画像は片付け、失敗は投げる(定期処理の失敗として残すため)", async () => {
    const [id, memo] = [newId(), newId()];
    await upload(id);
    const now = (await uploadedAt(id)) + 40 * DAY_MS;
    await save(memo, "本文", { trashedAt: now - (TRASH_DAYS + 1) * DAY_MS });
    // 期限切れに削除の印を付ける書き込み(batch)だけを失敗させる
    const failure = new Error("D1 batch failed");
    const DB = {
      prepare: (query: string) => env.DB.prepare(query),
      batch: () => Promise.reject(failure),
    } as unknown as D1Database;

    await expect(
      worker.scheduled(createScheduledController({ scheduledTime: now }), { ...env, DB }),
    ).rejects.toMatchObject({ errors: [failure] });
    expect(await stored(id)).toEqual([false, false]);
  });
});

// R2 は、一覧を1回に最大1000件ずつ返し、1回に1000件まで消せる。本物に1000件以上置くのは重いため、偽物で確かめる
describe("たくさんあるとき", () => {
  // 一覧を pageSize 件ずつ返し、消した呼び出しを覚える偽物の置き場所
  function fakeBucket(keys: string[], pageSize: number) {
    const deleted: string[][] = [];
    const uploaded = new Date(0);
    const bucket = {
      async list({ cursor }: R2ListOptions = {}) {
        const start = Number(cursor ?? 0);
        const end = start + pageSize;
        return {
          objects: keys.slice(start, end).map((key) => ({ key, uploaded })),
          truncated: end < keys.length,
          cursor: String(end),
          delimitedPrefixes: [],
        };
      },
      async delete(keys: string | string[]) {
        deleted.push([keys].flat());
      },
    };
    return { bucket: bucket as unknown as R2Bucket, deleted };
  }

  it("一覧が何回かに分けて返っても、全部を見て消す", async () => {
    const keys = [newId(), newId(), newId()].map((id) => imageKey(id, "large"));
    const { bucket, deleted } = fakeBucket(keys, 2);
    await purgeOrphanImages(drizzle(env.DB), bucket, 100 * DAY_MS);
    expect(deleted.flat()).toEqual(keys);
  });

  it("1000件を超えたら、1000件ずつ分けて消す", async () => {
    const keys = Array.from({ length: 1001 }, () => imageKey(newId(), "thumb"));
    const { bucket, deleted } = fakeBucket(keys, 1000);
    await purgeOrphanImages(drizzle(env.DB), bucket, 100 * DAY_MS);
    expect(deleted.map((batch) => batch.length)).toEqual([1000, 1]);
    expect(deleted.flat()).toEqual(keys);
  });
});
