import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { TRASH_DAYS } from "#shared/memo";
import { DAY_MS } from "#shared/time";
import worker from "./index";
import { signIn, newId } from "./test/api";
import { find, save } from "./test/memos";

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
    await save(over, "本文", { trashedAt: NOW - (TRASH_DAYS + 1) * DAY_MS });
    await save(exactly, "本文", { trashedAt: NOW - TRASH_DAYS * DAY_MS });
    await runScheduled();
    expect(await find(over)).toMatchObject({ deletedAt: NOW });
    expect(await find(exactly)).toMatchObject({ deletedAt: NOW });
  });

  it("30日に満たないメモ・ゴミ箱に入っていないメモは、残す", async () => {
    const young = newId();
    const kept = newId();
    await save(young, "本文", { trashedAt: NOW - TRASH_DAYS * DAY_MS + 1 });
    await save(kept, "本文", { trashedAt: null });
    await runScheduled();
    expect(await find(young)).toMatchObject({ deletedAt: null });
    expect(await find(kept)).toMatchObject({ deletedAt: null });
  });
});
