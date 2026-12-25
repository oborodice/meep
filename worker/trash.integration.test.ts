import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TRASH_DAYS } from "#shared/memo";
import { DAY_MS } from "#shared/time";
import worker from "./index";
import { signIn, newId } from "./test/api";
import { put as putCategory, remove as removeCategory } from "./test/categories";
import { find, save } from "./test/memos";
import { purgeExpiredTrash } from "./trash";

// サーバの時計。変更が届く時刻を決めるため、進めるまで止めておく
const START = Date.now();
const EXPIRY_MS = TRASH_DAYS * DAY_MS;

beforeAll(signIn);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

// 定期処理を、time に動いたものとして動かす。Worker の定期処理を、本番と同じ形の引数で直接呼ぶ。
// テストの仕組みの exports.default.scheduled は、渡したものをそのまま引数にして呼ぶため(時刻が日付の形のまま届く)、使わない
async function runScheduled(time: number): Promise<void> {
  await worker.scheduled(createScheduledController({ scheduledTime: time }), env);
}

describe("ゴミ箱の期限切れ(定期処理)", () => {
  it("ゴミ箱に入れて30日たったメモに、動いた時刻で削除の印を付ける(ちょうど30日で消し、それまでは残す)", async () => {
    const id = newId();
    await save(id, "本文", { trashedAt: START });
    await runScheduled(START + EXPIRY_MS - 1);
    expect(await find(id)).toMatchObject({ body: "本文", deletedAt: null });
    await runScheduled(START + EXPIRY_MS);
    expect(await find(id)).toMatchObject({ deletedAt: START + EXPIRY_MS });
  });

  it("ゴミ箱に入っていないメモは残す(戻したメモも)", async () => {
    const [kept, restored] = [newId(), newId()];
    await save(kept, "本文", { trashedAt: null });
    await save(restored, "本文", { trashedAt: START });
    await save(restored, "本文", { trashedAt: null, changed: ["trashedAt"] });
    await runScheduled(START + 2 * EXPIRY_MS);
    expect(await find(kept)).toMatchObject({ deletedAt: null });
    expect(await find(restored)).toMatchObject({ deletedAt: null });
  });

  it("端末で入れてから遅れて届いたメモは、届いてから30日残す。画面に出す、入れた時刻は変えない", async () => {
    const trashedAt = START - EXPIRY_MS - DAY_MS;
    const [created, edited] = [newId(), newId()];
    // 書いてすぐ入れたメモは初めからゴミ箱に入って届き、前からあるメモは、入れた変更だけが届く
    vi.setSystemTime(START - DAY_MS);
    await save(edited, "ほかの端末で書き足した本文");
    vi.setSystemTime(START);
    await save(created, "本文", { trashedAt });
    await save(edited, "古い本文", { trashedAt, changed: ["trashedAt"] });

    await runScheduled(START + EXPIRY_MS - 1);
    expect(await find(created)).toMatchObject({ trashedAt, deletedAt: null });
    expect(await find(edited)).toMatchObject({
      body: "ほかの端末で書き足した本文",
      trashedAt,
      deletedAt: null,
    });
    await runScheduled(START + EXPIRY_MS);
    expect(await find(created)).toMatchObject({ deletedAt: START + EXPIRY_MS });
    expect(await find(edited)).toMatchObject({ deletedAt: START + EXPIRY_MS });
  });

  it("ゴミ箱に入れた後で本文を直しても、期限は延びない", async () => {
    const id = newId();
    await save(id, "本文", { trashedAt: START });
    vi.setSystemTime(START + DAY_MS);
    await save(id, "直した本文", { trashedAt: START, changed: ["body"] });
    await runScheduled(START + EXPIRY_MS);
    expect(await find(id)).toMatchObject({ deletedAt: START + EXPIRY_MS });
  });

  // サーバが入れるときは届いた時刻を書かないため、戻したときの古い時刻が残っている
  it("一度戻した後で、カテゴリの削除で入ったメモも、入ってから30日残す", async () => {
    const [id, categoryId] = [newId(), newId()];
    await putCategory(categoryId, "カテゴリ");
    await save(id, "本文", { categoryId, trashedAt: START });
    await save(id, "本文", { categoryId, trashedAt: null, changed: ["trashedAt"] });

    const removedAt = START + EXPIRY_MS;
    vi.setSystemTime(removedAt);
    await removeCategory(categoryId);
    await runScheduled(removedAt + EXPIRY_MS - 1);
    expect(await find(id)).toMatchObject({ trashedAt: removedAt, deletedAt: null });
  });

  it("届いた時刻を記録する前からゴミ箱にあるメモは、入れた時刻から数える", async () => {
    const id = newId();
    await save(id, "本文", { trashedAt: START - DAY_MS });
    await env.DB.prepare("UPDATE memos SET trash_received_at = NULL WHERE id = ?").bind(id).run();
    await runScheduled(START - DAY_MS + EXPIRY_MS);
    expect(await find(id)).toMatchObject({ deletedAt: START - DAY_MS + EXPIRY_MS });
  });

  it("期限切れを選んでから消すまでの間にゴミ箱から戻されたメモは、消さない", async () => {
    const restored = newId();
    await save(restored, "本文", { trashedAt: START });
    // 削除の印を付ける書き込み(batch)の直前に、ゴミ箱から戻す変更を届ける
    const DB = {
      prepare: (query: string) => env.DB.prepare(query),
      batch: async (statements: D1PreparedStatement[]) => {
        await save(restored, "本文", { trashedAt: null });
        return env.DB.batch(statements);
      },
    } as unknown as D1Database;
    await purgeExpiredTrash(drizzle(DB), START + EXPIRY_MS);
    expect(await find(restored)).toMatchObject({ body: "本文", trashedAt: null, deletedAt: null });
  });
});
