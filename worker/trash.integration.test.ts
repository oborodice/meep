import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { DAY_MS } from "#shared/time";
import worker from "./index";
import { TRASH_PURGE_LIMIT } from "./trash";
import { signIn, newId } from "./test/api";
import { find, pull, save } from "./test/memos";

// 定期処理が動く時刻
const NOW = 100 * DAY_MS;

beforeAll(signIn);

// 定期処理を、NOW に動いたものとして動かす。Worker の定期処理を、本番と同じ形の引数で直接呼ぶ。
// テストの仕組みの exports.default.scheduled は、渡したものをそのまま引数にして呼ぶため(時刻が日付の形のまま届く)、使わない
async function runScheduled(): Promise<void> {
  await worker.scheduled(createScheduledController({ scheduledTime: NOW }), env);
}

describe("ゴミ箱の期限切れ(定期処理)", () => {
  it("ゴミ箱に入れて30日たったメモに、動いた時刻で削除の印を付ける(ちょうど30日も消す)", async () => {
    const over = newId();
    const exactly = newId();
    await save(over, "本文", { trashedAt: NOW - 31 * DAY_MS });
    await save(exactly, "本文", { trashedAt: NOW - 30 * DAY_MS });
    await runScheduled();
    expect(await find(over)).toMatchObject({ deletedAt: NOW });
    expect(await find(exactly)).toMatchObject({ deletedAt: NOW });
  });

  it("30日に満たないメモ・ゴミ箱に入っていないメモは、残す", async () => {
    const young = newId();
    const kept = newId();
    await save(young, "本文", { trashedAt: NOW - 30 * DAY_MS + 1 });
    await save(kept, "本文", { trashedAt: null });
    await runScheduled();
    expect(await find(young)).toMatchObject({ deletedAt: null });
    expect(await find(kept)).toMatchObject({ deletedAt: null });
  });

  it("1回に消すのは上限の数まで(古く入れたものから)、残りは次の回に消す", async () => {
    // 先頭ほど新しく入れたメモ。先頭の1件だけが上限からあふれる
    const ids = Array.from({ length: TRASH_PURGE_LIMIT + 1 }, () => newId());
    await Promise.all(ids.map((id, i) => save(id, "本文", { trashedAt: NOW - 31 * DAY_MS - i })));
    const [newest, ...older] = ids;
    await runScheduled();
    const { memos } = await pull();
    const deletedAt = (id: string) => memos.find((memo) => memo.id === id)?.deletedAt;
    expect(older.map(deletedAt)).toEqual(older.map(() => NOW));
    expect(deletedAt(newest)).toBeNull();
    await runScheduled();
    expect(await find(newest)).toMatchObject({ deletedAt: NOW });
  });
});
