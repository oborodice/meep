import { beforeAll, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { categories, counters, memos } from "./schema";
import { changedSince, markDeleted, toChanges, upsertChange } from "./synced";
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

// since より後に変わった行を、端末に返す形で読む
const changesOf = async (table: typeof memos | typeof categories, since: number, limit?: number) =>
  toChanges(await changedSince(db, table, since, limit), since);

// 今の番号(メモとカテゴリで共通。seq.ts)
const currentSeq = async () => (await db.select().from(counters).get())!.value;

describe.each(tables)("$name", ({ table, save, deletedAt, saveWithContent, content, cleared }) => {
  describe("changedSince・toChanges", () => {
    it("since より後に変わった行を、番号の順に、番号と変更の印を除いて返し、最後の番号を返す", async () => {
      const [first, second] = [newId(), newId()];
      await save(first);
      const since = await currentSeq();
      await save(second);
      await save(first);

      const { rows, seq } = await changesOf(table, since);
      expect(rows.map(({ id }) => id)).toEqual([second, first]);
      expect(rows.some((row) => "seq" in row || "changeTokens" in row)).toBe(false);
      expect(seq).toBe(since + 2);
    });

    it("limit を渡すと、番号の小さい方からその数だけ返す。返した番号から続けて受け取ると、残りが届く", async () => {
      const [first, second, third] = [newId(), newId(), newId()];
      const since = await currentSeq();
      for (const id of [first, second, third]) await save(id);

      const page = await changesOf(table, since, 2);
      expect(page.rows.map(({ id }) => id)).toEqual([first, second]);
      expect(page.seq).toBe(since + 2);
      const rest = await changesOf(table, page.seq, 2);
      expect(rest.rows.map(({ id }) => id)).toEqual([third]);
    });

    it("変わった行がなければ、空と since をそのまま返す", async () => {
      const since = await currentSeq();
      expect(await changesOf(table, since)).toEqual({ rows: [], seq: since });
    });
  });

  describe("markDeleted", () => {
    it("渡した時刻で削除の印を付け、1件ずつ別の番号で差分に出す", async () => {
      const ids = [newId(), newId()];
      for (const id of ids) await save(id);
      const since = await currentSeq();

      await markDeleted(db, table, ids, NOW);
      const { rows, seq } = await changesOf(table, since);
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
      expect((await changesOf(table, since)).rows).toEqual([]);
      expect(await deletedAt(id)).toBe(NOW);
    });

    it("渡した条件に合わない行には何もしない", async () => {
      const [kept, deleted] = [newId(), newId()];
      for (const id of [kept, deleted]) await save(id);

      await markDeleted(db, table, [kept, deleted], NOW, eq(table.id, deleted));
      expect(await deletedAt(kept)).toBeNull();
      expect(await deletedAt(deleted)).toBe(NOW);
    });

    it("サーバにない行は、中身のない、削除の印だけの行を作り、差分に出す", async () => {
      const id = newId();
      const since = await currentSeq();

      await markDeleted(db, table, [id], NOW);
      const { rows } = await changesOf(table, since);
      expect(rows).toEqual([expect.objectContaining({ id, deletedAt: NOW, ...cleared })]);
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
    const PHONE = "phone";
    const upsert = (
      id: string,
      changes: { updatedAt?: number } = {},
      { deviceId = PHONE, token = newId() } = {},
    ) => withNextSeq(db, [upsertChange(db, table, { deviceId, token }, row(id), changes)]);

    it("サーバにない行は、渡した行で作り、新しい番号で差分に出す", async () => {
      const id = newId();
      const since = await currentSeq();

      const [, written, redelivered] = await upsert(id);
      expect([written, redelivered]).toEqual([[{ deletedAt: null }], []]);
      const { rows } = await changesOf(table, since);
      expect(rows).toEqual([{ ...row(id), deletedAt: null }]);
    });

    it("ある行は、変えた項目だけを書き換え、新しい番号で差分に出す", async () => {
      const id = newId();
      await saveWithContent(id);
      const before = await content(id);
      const since = await currentSeq();

      const [, written, redelivered] = await upsert(id, { updatedAt: 5 });
      expect([written, redelivered]).toEqual([[{ deletedAt: null }], []]);
      const { rows } = await changesOf(table, since);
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
      const { rows } = await changesOf(table, since);
      expect(rows).toEqual([
        expect.objectContaining({ id, deletedAt: NOW, updatedAt: 1, ...cleared }),
      ]);
    });

    // 送った端末は、送り直すまでの間に受け取った、ほかの端末の変更を、画面に出さずに読み飛ばしている
    it("もう書いた変更の送り直しは、何度でも、中身を変えず、新しい番号で差分にもう一度出す", async () => {
      const id = newId();
      const token = newId();
      await upsert(id, {}, { token });
      await upsert(id, { updatedAt: 9 }, { deviceId: "computer" });

      for (const _ of [1, 2]) {
        const since = await currentSeq();
        const [, written, redelivered] = await upsert(id, { updatedAt: 5 }, { token });
        expect([written, redelivered]).toEqual([[], [{ deletedAt: null }]]);
        const { rows } = await changesOf(table, since);
        expect(rows).toEqual([expect.objectContaining({ id, updatedAt: 9 })]);
      }
    });

    // サインインし直すと、送信待ちは端末に残ったまま、サーバの付ける端末の ID が変わる
    it("もう書いた変更を、サインインし直して別の端末の ID で送り直しても、中身を変えない", async () => {
      const id = newId();
      const token = newId();
      await upsert(id, {}, { token });
      await upsert(id, { updatedAt: 9 }, { deviceId: "computer" });
      const since = await currentSeq();

      const [, written, redelivered] = await upsert(
        id,
        { updatedAt: 5 },
        { deviceId: "phone-again", token },
      );
      expect([written, redelivered]).toEqual([[], [{ deletedAt: null }]]);
      const { rows } = await changesOf(table, since);
      expect(rows).toEqual([expect.objectContaining({ id, updatedAt: 9 })]);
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

  expect((await changesOf(categories, since)).rows).toEqual([]);
  await markDeleted(db, categories, [id], NOW);
  expect((await memoApi.find(id))?.deletedAt).toBeNull();
});
