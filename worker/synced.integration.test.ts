import { beforeAll, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { categories, counters, memos } from "./schema";
import { changedSince, markDeleted, resendDeletion } from "./synced";
import { withNextSeq } from "./seq";
import { newId, signIn } from "./test/api";
import * as categoryApi from "./test/categories";
import * as memoApi from "./test/memos";

// 行は画面用の API で入れる。メモとカテゴリの両方で、同じ決まりになることを確かめる
beforeAll(signIn);

const db = drizzle(env.DB);
const NOW = 1_000;

const tables = [
  {
    name: "メモ",
    table: memos,
    save: (id: string) => memoApi.save(id, "本文"),
    deletedAt: async (id: string) => (await memoApi.find(id))?.deletedAt,
    // 画像も付けて入れ、中身(本文と画像の一覧)を返す
    saveWithContent: (id: string) =>
      memoApi.save(id, "本文", {
        images: [{ id: newId(), width: 1, height: 1, type: "image/webp" }],
      }),
    content: async (id: string) => {
      const memo = await memoApi.find(id);
      return { body: memo?.body, images: memo?.images };
    },
    cleared: { body: "", images: [] },
  },
  {
    name: "カテゴリ",
    table: categories,
    save: (id: string) => categoryApi.put(id, "名前"),
    deletedAt: async (id: string) => (await categoryApi.find(id))?.deletedAt,
    saveWithContent: (id: string) => categoryApi.put(id, "名前"),
    content: async (id: string) => ({ name: (await categoryApi.find(id))?.name }),
    cleared: { name: "" },
  },
] as const;

// 今の番号(メモとカテゴリで共通。seq.ts)
const currentSeq = async () => (await db.select().from(counters).get())!.value;

describe.each(tables)("$name", ({ table, save, deletedAt, saveWithContent, content, cleared }) => {
  describe("changedSince", () => {
    it("since より後に変わった行を、番号の順に、番号を除いて返し、最後の番号を返す", async () => {
      const [first, second] = [newId(), newId()];
      await save(first);
      const since = await currentSeq();
      await save(second);
      await save(first);

      const { rows, seq } = await changedSince(db, table, since);
      expect(rows.map(({ id }) => id)).toEqual([second, first]);
      expect(rows.every((row) => !("seq" in row))).toBe(true);
      expect(seq).toBe(since + 2);
    });

    it("変わった行がなければ、空と since をそのまま返す", async () => {
      const since = await currentSeq();
      expect(await changedSince(db, table, since)).toEqual({ rows: [], seq: since });
    });
  });

  describe("markDeleted", () => {
    it("渡した時刻で削除の印を付け、1件ずつ別の番号で差分に出す", async () => {
      const ids = [newId(), newId()];
      for (const id of ids) await save(id);
      const since = await currentSeq();

      await markDeleted(db, table, ids, NOW);
      const { rows, seq } = await changedSince(db, table, since);
      expect(rows.map(({ id }) => id).sort()).toEqual([...ids].sort());
      expect(rows.map(({ deletedAt }) => deletedAt)).toEqual([NOW, NOW]);
      expect(seq).toBe(since + 2);
    });

    it("中身を空にする(消した内容をサーバに残さない)", async () => {
      const id = newId();
      await saveWithContent(id);

      await markDeleted(db, table, [id], NOW);
      expect(await content(id)).toEqual(cleared);
    });

    it("削除済みの行には何もしない(削除の時刻も変えず、差分にも出ない)", async () => {
      const id = newId();
      await save(id);
      await markDeleted(db, table, [id], NOW);
      const since = await currentSeq();

      await markDeleted(db, table, [id], NOW + 1);
      expect((await changedSince(db, table, since)).rows).toEqual([]);
      expect(await deletedAt(id)).toBe(NOW);
    });

    it("サーバにない行には何もしない", async () => {
      const id = newId();
      const since = await currentSeq();

      await markDeleted(db, table, [id], NOW);
      expect((await changedSince(db, table, since)).rows).toEqual([]);
    });

    it("渡した行がなければ、何も変えない(番号も進めない)", async () => {
      const since = await currentSeq();
      await markDeleted(db, table, [], NOW);
      expect(await currentSeq()).toBe(since);
    });
  });

  describe("resendDeletion", () => {
    it("削除済みの行は、中身も削除の時刻も変えず、新しい番号で差分にもう一度出す", async () => {
      const id = newId();
      await saveWithContent(id);
      await markDeleted(db, table, [id], NOW);
      const since = await currentSeq();

      await withNextSeq(db, [resendDeletion(db, table, id)]);
      const { rows } = await changedSince(db, table, since);
      expect(rows).toEqual([expect.objectContaining({ id, deletedAt: NOW, ...cleared })]);
    });

    it("削除していない行には何もしない(差分に出ない)", async () => {
      const id = newId();
      await save(id);
      const since = await currentSeq();

      await withNextSeq(db, [resendDeletion(db, table, id)]);
      expect((await changedSince(db, table, since)).rows).toEqual([]);
    });
  });
});

it("ほかの表の行は返さない・消さない", async () => {
  const id = newId();
  await memoApi.save(id, "本文");
  const since = (await currentSeq()) - 1;

  expect((await changedSince(db, categories, since)).rows).toEqual([]);
  await markDeleted(db, categories, [id], NOW);
  expect((await memoApi.find(id))?.deletedAt).toBeNull();
});
