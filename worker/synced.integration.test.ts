import { beforeAll, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { nextChangeToken } from "#shared/change-token";
import { categories, counters, memos } from "./schema";
import { changedSince, markDeleted, upsertChange } from "./synced";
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
    // upsertChange に渡す行(中身は save と違うものにする)
    row: (id: string) => ({
      id,
      body: "別の本文",
      createdAt: 1,
      updatedAt: 1,
      trashedAt: null,
      categoryId: null,
      images: [],
    }),
  },
  {
    name: "カテゴリ",
    table: categories,
    save: (id: string) => categoryApi.put(id, "名前"),
    deletedAt: async (id: string) => (await categoryApi.find(id))?.deletedAt,
    saveWithContent: (id: string) => categoryApi.put(id, "名前"),
    content: async (id: string) => ({ name: (await categoryApi.find(id))?.name }),
    cleared: { name: "" },
    row: (id: string) => ({ id, name: "別の名前", position: 0, createdAt: 1, updatedAt: 1 }),
  },
] as const;

// 今の番号(メモとカテゴリで共通。seq.ts)
const currentSeq = async () => (await db.select().from(counters).get())!.value;

describe.each(tables)("$name", ({ table, save, deletedAt, saveWithContent, content, cleared }) => {
  describe("changedSince", () => {
    it("since より後に変わった行を、番号の順に、番号と変更の印を除いて返し、最後の番号を返す", async () => {
      const [first, second] = [newId(), newId()];
      await save(first);
      const since = await currentSeq();
      await save(second);
      await save(first);

      const { rows, seq } = await changedSince(db, table, since);
      expect(rows.map(({ id }) => id)).toEqual([second, first]);
      expect(rows.some((row) => "seq" in row || "changeTokens" in row)).toBe(false);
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

    it("渡した条件に合わない行には何もしない", async () => {
      const [kept, deleted] = [newId(), newId()];
      for (const id of [kept, deleted]) await save(id);

      await markDeleted(db, table, [kept, deleted], NOW, eq(table.id, deleted));
      expect(await deletedAt(kept)).toBeNull();
      expect(await deletedAt(deleted)).toBe(NOW);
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
});

describe.each(tables)(
  "$name: upsertChange",
  ({ table, saveWithContent, content, cleared, row }) => {
    // token を省くと、毎回新しい変更として書く
    const upsert = (id: string, changes: { updatedAt?: number } = {}, { token = newId() } = {}) =>
      withNextSeq(db, [upsertChange(db, table, token, row(id), changes)]);

    it("サーバにない行は、渡した行で作り、新しい番号で差分に出す", async () => {
      const id = newId();
      const since = await currentSeq();

      const [, written, redelivered] = await upsert(id);
      expect([written, redelivered]).toEqual([[{ deletedAt: null }], []]);
      const { rows } = await changedSince(db, table, since);
      expect(rows).toEqual([{ ...row(id), deletedAt: null }]);
    });

    it("ある行は、変えた項目だけを書き換え、新しい番号で差分に出す", async () => {
      const id = newId();
      await saveWithContent(id);
      const before = await content(id);
      const since = await currentSeq();

      const [, written, redelivered] = await upsert(id, { updatedAt: 5 });
      expect([written, redelivered]).toEqual([[{ deletedAt: null }], []]);
      const { rows } = await changedSince(db, table, since);
      expect(rows).toEqual([expect.objectContaining({ id, updatedAt: 5 })]);
      expect(await content(id)).toEqual(before);
    });

    it("削除済みの行は、中身も削除の時刻も変えず、新しい番号で差分にもう一度出す", async () => {
      const id = newId();
      await saveWithContent(id);
      await markDeleted(db, table, [id], NOW);
      const since = await currentSeq();

      const [, written, redelivered] = await upsert(id, { updatedAt: 5 });
      expect([written, redelivered]).toEqual([[], [{ deletedAt: NOW }]]);
      const { rows } = await changedSince(db, table, since);
      expect(rows).toEqual([
        expect.objectContaining({ id, deletedAt: NOW, updatedAt: 1, ...cleared }),
      ]);
    });

    // 送った端末は、送り直すまでの間に受け取った、ほかの端末の変更を、画面に出さずに読み飛ばしている
    it("もう書いた変更の送り直しは、何度でも、中身を変えず、新しい番号で差分にもう一度出す", async () => {
      const id = newId();
      const token = newId();
      await upsert(id, {}, { token });
      await upsert(id, { updatedAt: 9 });

      for (const _ of [1, 2]) {
        const since = await currentSeq();
        const [, written, redelivered] = await upsert(id, { updatedAt: 5 }, { token });
        expect([written, redelivered]).toEqual([[], [{ deletedAt: null }]]);
        const { rows } = await changedSince(db, table, since);
        expect(rows).toEqual([expect.objectContaining({ id, updatedAt: 9 })]);
      }
    });

    describe("印の前後", () => {
      const earlier = nextChangeToken(undefined, NOW);
      const later = nextChangeToken(earlier, NOW + 1);

      it("後の変更を書いた後に、遅れて届いた前の変更は、中身を変えず、新しい番号で差分にもう一度出す", async () => {
        const id = newId();
        await upsert(id);
        await upsert(id, { updatedAt: 9 }, { token: later });
        const since = await currentSeq();

        const [, written, redelivered] = await upsert(id, { updatedAt: 5 }, { token: earlier });
        expect([written, redelivered]).toEqual([[], [{ deletedAt: null }]]);
        const { rows } = await changedSince(db, table, since);
        expect(rows).toEqual([expect.objectContaining({ id, updatedAt: 9 })]);
      });

      it("順に届けば、後の変更も書く", async () => {
        const id = newId();
        await upsert(id, {}, { token: earlier });
        const [, written] = await upsert(id, { updatedAt: 9 }, { token: later });
        expect(written).toEqual([{ deletedAt: null }]);
      });

      it("遅れて届いた前の変更は、間にほかの保存場所の変更を書いていても、中身を変えない", async () => {
        const id = newId();
        await upsert(id);
        await upsert(id, {}, { token: later });
        await upsert(id, { updatedAt: 9 }, { token: nextChangeToken(undefined, NOW + 2) });

        const [, written] = await upsert(id, { updatedAt: 5 }, { token: earlier });
        expect(written).toEqual([]);
      });

      it("ほかの保存場所で作った印とは、前後を比べず、届いた順に書く", async () => {
        const id = newId();
        await upsert(id, {}, { token: later });
        const elsewhere = nextChangeToken(undefined, NOW);
        const [, written] = await upsert(id, { updatedAt: 5 }, { token: elsewhere });
        expect(written).toEqual([{ deletedAt: null }]);
      });
    });

    // 前の版のサーバは、印(乱数)を、端末の ID で引く形で書いた
    it("前の版のサーバが書いた変更を、新しい版にしてから送り直しても、中身を変えない", async () => {
      const id = newId();
      const token = newId();
      await upsert(id);
      await db
        .update(table)
        .set({ changeTokens: { [newId()]: token } })
        .where(eq(table.id, id));

      const [, written] = await upsert(id, { updatedAt: 5 }, { token });
      expect(written).toEqual([]);
    });

    it("印を持たない行(印を覚える前の版で書いた行)も、書き換えて印を覚える", async () => {
      const id = newId();
      const token = newId();
      await upsert(id);
      await db.update(table).set({ changeTokens: null }).where(eq(table.id, id));

      const updatedAt = async () =>
        (await db.select().from(table).where(eq(table.id, id)).get())?.updatedAt;
      await upsert(id, { updatedAt: 5 }, { token });
      expect(await updatedAt()).toBe(5);
      await upsert(id, { updatedAt: 6 }, { token });
      expect(await updatedAt()).toBe(5);
    });
  },
);

it("ほかの表の行は返さない・消さない", async () => {
  const id = newId();
  await memoApi.save(id, "本文");
  const since = (await currentSeq()) - 1;

  expect((await changedSince(db, categories, since)).rows).toEqual([]);
  await markDeleted(db, categories, [id], NOW);
  expect((await memoApi.find(id))?.deletedAt).toBeNull();
});
