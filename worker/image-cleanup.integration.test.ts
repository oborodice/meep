import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { beforeAll, describe, expect, it } from "vitest";
import { TRASH_DAYS } from "#shared/memo";
import { silenceErrors } from "#shared/test/console";
import { memoImage } from "#shared/test/memo";
import { DAY_MS } from "#shared/time";
import { ORPHAN_IMAGE_DAYS, purgeOrphanImages } from "./image-cleanup";
import { imageIdOf, imageKey } from "./image-keys";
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

// 本物の置き場所の、渡した操作だけを替えたもの
const bucketWith = (overrides: object) =>
  ({
    list: (options: R2ListOptions) => env.IMAGES.list(options),
    get: (key: string) => env.IMAGES.get(key),
    put: (key: string, value: string) => env.IMAGES.put(key, value),
    delete: (keys: string[]) => env.IMAGES.delete(keys),
    ...overrides,
  }) as unknown as R2Bucket;

// 掃除を、time に動いた定期処理として動かす
const purge = (time: number) => purgeOrphanImages(drizzle(env.DB), env.IMAGES, time);

// どのメモにも付いていないと、初めて分かる時刻と、それを消す時刻
const FOUND = 1000 * DAY_MS;
const EXPIRED = FOUND + ORPHAN_IMAGE_DAYS * DAY_MS;

describe("どのメモにも付いていない画像を消す", () => {
  it("付いていないと分かってから日数がたったら、大きい画像もサムネイルも消す(ちょうどで消し、それまでは残す)", async () => {
    const id = newId();
    await upload(id);
    await purge(FOUND);
    await purge(EXPIRED - 1);
    expect(await stored(id)).toEqual([true, true]);
    await purge(EXPIRED);
    expect(await stored(id)).toEqual([false, false]);
  });

  it("メモに付いている画像は残す。ゴミ箱のメモに付いている画像も残す(戻せるように)", async () => {
    const [kept, trashed] = [newId(), newId()];
    await upload(kept);
    await upload(trashed);
    await save(newId(), "本文", { images: [memoImage(kept)] });
    await save(newId(), "本文", { images: [memoImage(trashed)], trashedAt: 1 });
    await purge(FOUND);
    await purge(EXPIRED);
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

    await purge(FOUND);
    await purge(EXPIRED);
    expect(await stored(deleted)).toEqual([false, false]);
    expect(await stored(removed)).toEqual([false, false]);
    expect(await stored(left)).toEqual([true, true]);
  });

  it("大きい画像だけが残っている画像(送っている途中で止まった)も消す", async () => {
    const id = newId();
    await upload(id, ["large"]);
    await purge(FOUND);
    await purge(EXPIRED);
    expect(await stored(id)).toEqual([false, false]);
  });

  // D1 を前の時点に戻すと、消えたメモが戻る。付け直されたときも同じ
  it("メモにまた付いた画像は残し、その後で外れたら、外れたと分かってから数え直す", async () => {
    const [id, memo] = [newId(), newId()];
    await upload(id);
    await purge(FOUND);
    await save(memo, "本文", { images: [memoImage(id)] });
    await purge(EXPIRED);
    expect(await stored(id)).toEqual([true, true]);

    await remove(memo);
    const foundAgain = EXPIRED + DAY_MS;
    await purge(foundAgain);
    await purge(foundAgain + ORPHAN_IMAGE_DAYS * DAY_MS - 1);
    expect(await stored(id)).toEqual([true, true]);
    await purge(foundAgain + ORPHAN_IMAGE_DAYS * DAY_MS);
    expect(await stored(id)).toEqual([false, false]);
  });

  it("消すのに失敗したら、失敗を投げ、次の回で消す(数え直さない)", async () => {
    const id = newId();
    await upload(id);
    await purge(FOUND);
    const failure = new Error("R2 delete failed");
    const bucket = bucketWith({ delete: () => Promise.reject(failure) });
    await expect(purgeOrphanImages(drizzle(env.DB), bucket, EXPIRED)).rejects.toBe(failure);
    await purge(EXPIRED + DAY_MS);
    expect(await stored(id)).toEqual([false, false]);
  });

  it.each(["get", "put"])(
    "記録の読み書き(%s)に失敗したら、失敗を投げる(定期処理の失敗として残すため)",
    async (operation) => {
      const failure = new Error("R2 record failed");
      const bucket = bucketWith({ [operation]: () => Promise.reject(failure) });
      await expect(purgeOrphanImages(drizzle(env.DB), bucket, FOUND)).rejects.toBe(failure);
    },
  );

  // 長くオフラインだった端末は、消えた画像を送り直す。付くメモは、その後で届く
  it("消した画像がまた置かれたら、初めから数え直す", async () => {
    const id = newId();
    await upload(id);
    await purge(FOUND);
    await purge(EXPIRED);
    await upload(id);
    await purge(EXPIRED + DAY_MS);
    expect(await stored(id)).toEqual([true, true]);
  });

  it("一覧と記録を読んでいる間にメモに付け直された画像は、消さない", async () => {
    const id = newId();
    await upload(id);
    await purge(FOUND);
    // 記録は、一覧の後に読む
    const bucket = bucketWith({
      get: async (key: string) => {
        const record = await env.IMAGES.get(key);
        await save(newId(), "本文", { images: [memoImage(id)] });
        return record;
      },
    });
    await purgeOrphanImages(drizzle(env.DB), bucket, EXPIRED);
    expect(await stored(id)).toEqual([true, true]);
  });

  it("画像の置き場所の外にあるものには触れない", async () => {
    const id = newId();
    await env.IMAGES.put(`other/${id}`, "x");
    await purge(FOUND);
    await purge(EXPIRED);
    expect(await env.IMAGES.head(`other/${id}`)).not.toBeNull();
  });
});

describe("定期処理", () => {
  const runScheduled = (time: number, bindings = env) =>
    worker.scheduled(createScheduledController({ scheduledTime: time }), bindings);

  it("ゴミ箱の期限切れで消したメモの画像は、消した回から数える", async () => {
    const id = newId();
    await upload(id);
    const emptied = Date.now() + (TRASH_DAYS + 1) * DAY_MS;
    await save(newId(), "本文", { images: [memoImage(id)], trashedAt: Date.now() });
    await runScheduled(emptied);
    expect(await stored(id)).toEqual([true, true]);
    await runScheduled(emptied + ORPHAN_IMAGE_DAYS * DAY_MS);
    expect(await stored(id)).toEqual([false, false]);
  });

  it("ゴミ箱の期限切れを消せなくても、画像は片付け、失敗は投げる(定期処理の失敗として残すため)", async () => {
    const id = newId();
    await upload(id);
    const found = Date.now() + (TRASH_DAYS + 1) * DAY_MS;
    await runScheduled(found);
    await save(newId(), "本文", { trashedAt: Date.now() });
    silenceErrors();
    // 期限切れに削除の印を付ける書き込み(batch)だけを失敗させる
    const failure = new Error("D1 batch failed");
    const DB = {
      prepare: (query: string) => env.DB.prepare(query),
      batch: () => Promise.reject(failure),
    } as unknown as D1Database;

    await expect(
      runScheduled(found + ORPHAN_IMAGE_DAYS * DAY_MS, { ...env, DB }),
    ).rejects.toMatchObject({ errors: [failure] });
    expect(await stored(id)).toEqual([false, false]);
  });
});

// R2 は、一覧を1回に最大1000件ずつ返し、1回に1000件まで消せる。本物に1000件以上置くのは重いため、偽物で確かめる
describe("たくさんあるとき", () => {
  // 一覧を pageSize 件ずつ返し、消した呼び出しを覚える偽物の置き場所。どの画像も、FOUND に付いていないと分かっている
  function fakeBucket(keys: string[], pageSize: number) {
    const deleted: string[][] = [];
    const record = Object.fromEntries(keys.map((key) => [imageIdOf(key), FOUND]));
    const bucket = {
      async list({ cursor }: R2ListOptions = {}) {
        const start = Number(cursor ?? 0);
        const end = start + pageSize;
        return {
          objects: keys.slice(start, end).map((key) => ({ key })),
          truncated: end < keys.length,
          cursor: String(end),
          delimitedPrefixes: [],
        };
      },
      async delete(keys: string | string[]) {
        deleted.push([keys].flat());
      },
      get: async () => ({ json: async () => record }),
      put: async () => null,
    };
    return { bucket: bucket as unknown as R2Bucket, deleted };
  }

  it("一覧が何回かに分けて返っても、全部を見て消す", async () => {
    const keys = [newId(), newId(), newId()].map((id) => imageKey(id, "large"));
    const { bucket, deleted } = fakeBucket(keys, 2);
    await purgeOrphanImages(drizzle(env.DB), bucket, EXPIRED);
    expect(deleted.flat()).toEqual(keys);
  });

  it("1000件を超えたら、1000件ずつ分けて消す", async () => {
    const keys = Array.from({ length: 1001 }, () => imageKey(newId(), "thumb"));
    const { bucket, deleted } = fakeBucket(keys, 1000);
    await purgeOrphanImages(drizzle(env.DB), bucket, EXPIRED);
    expect(deleted.map((batch) => batch.length)).toEqual([1000, 1]);
    expect(deleted.flat()).toEqual(keys);
  });
});
