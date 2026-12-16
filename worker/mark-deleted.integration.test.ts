import { beforeAll, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { markDeleted } from "./mark-deleted";
import { signIn, newId } from "./test/api";
import { find, memosSeq, pull, save } from "./test/memos";

// メモは画面用の API で入れ、結果は差分の受け取りで見る(ほかの端末に伝わるかまで確かめるため)
beforeAll(signIn);

const db = drizzle(env.DB);
const NOW = 1_000;

describe("markDeleted", () => {
  it("渡した時刻で削除の印を付け、1件ずつ別の番号で差分に出す", async () => {
    const ids = [newId(), newId()];
    for (const id of ids) await save(id, "本文");
    const since = await memosSeq();

    await markDeleted(db, ids, NOW);
    const { memos, seq } = await pull(since);
    expect(memos.map(({ id }) => id).sort()).toEqual([...ids].sort());
    expect(memos.map(({ deletedAt }) => deletedAt)).toEqual([NOW, NOW]);
    expect(seq).toBe(since + 2);
  });

  it("削除済みのメモには何もしない(削除の時刻も変えず、差分にも出ない)", async () => {
    const id = newId();
    await save(id, "本文");
    await markDeleted(db, [id], NOW);
    const since = await memosSeq();

    await markDeleted(db, [id], NOW + 1);
    expect((await pull(since)).memos).toEqual([]);
    expect((await find(id))?.deletedAt).toBe(NOW);
  });

  it("サーバーにないメモには何もしない", async () => {
    const id = newId();
    const since = await memosSeq();

    await markDeleted(db, [id], NOW);
    expect((await pull(since)).memos).toEqual([]);
    expect(await find(id)).toBeUndefined();
  });

  it("渡したメモがなければ、何も変えない(番号も進めない)", async () => {
    const since = await memosSeq();
    await markDeleted(db, [], NOW);
    expect(await pull(since)).toEqual({ memos: [], seq: since });
  });
});
