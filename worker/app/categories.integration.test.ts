import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { CategoryInput } from "#shared/api";
import { MAX_CATEGORY_NAME_LENGTH } from "#shared/category";
import { callApi, signIn, newId } from "../test/api";
import { currentBuild } from "../test/build";
import { categoriesSeq, find, pull, put, putRaw, remove } from "../test/categories";
import { memosSeq, save as saveMemo } from "../test/memos";

beforeAll(signIn);

describe("差分の受け取り(GET)", () => {
  it("since より後に変わったカテゴリだけを、変わった順に返す(削除したものも含む)", async () => {
    const [a, b] = [newId(), newId()];
    await put(a, "A");
    const since = await categoriesSeq();
    await put(b, "B");
    await remove(a);

    const { categories, seq } = await pull(since);
    expect(categories.map(({ id }) => id)).toEqual([b, a]);
    expect(categories[1].deletedAt).toEqual(expect.any(Number));
    expect(seq).toBe(since + 2);
  });

  it("カテゴリの形は画面の Category と同じ名前で、中の番号(seq)は出さない", async () => {
    const id = newId();
    const since = await categoriesSeq();
    await put(id, "買い物", { position: 3, createdAt: 10, updatedAt: 20 });
    expect((await pull(since)).categories).toEqual([
      { id, name: "買い物", position: 3, createdAt: 10, updatedAt: 20, deletedAt: null },
    ]);
  });

  it("番号はメモと共通で、メモとカテゴリの番号は重ならない", async () => {
    const before = await memosSeq();
    await put(newId(), "カテゴリ");
    await saveMemo(newId(), "メモ");
    const memoSeq = await memosSeq();
    const categorySeq = await categoriesSeq();
    expect(new Set([memoSeq, categorySeq]).size).toBe(2);
    expect(Math.min(memoSeq, categorySeq)).toBeGreaterThan(before);
  });
});

describe("追加と変更(PUT)", () => {
  it("名前・並び順・変えた時刻を上書きし、作った時刻は最初のまま", async () => {
    const id = newId();
    await put(id, "最初", { position: 0, createdAt: 100 });
    await put(id, "変更", { position: 5, createdAt: 999, updatedAt: 200 });
    expect(await find(id)).toMatchObject({
      name: "変更",
      position: 5,
      createdAt: 100,
      updatedAt: 200,
    });
  });
});

describe("削除(DELETE)", () => {
  it("削除の印を付ける。削除した後に届いた変更では生き返らない", async () => {
    const id = newId();
    await put(id, "消す");
    await remove(id);
    const deletedAt = (await find(id))?.deletedAt;
    expect(deletedAt).toEqual(expect.any(Number));

    await put(id, "変更");
    expect(await find(id)).toMatchObject({ name: "消す", deletedAt });
  });

  it("削除の時刻は、サーバーの時計で付ける", async () => {
    const id = newId();
    await put(id, "消す", { createdAt: 1 });
    const before = Date.now();
    await remove(id);
    const after = Date.now();

    const deletedAt = (await find(id))?.deletedAt;
    expect(deletedAt).toBeGreaterThanOrEqual(before);
    expect(deletedAt).toBeLessThanOrEqual(after);
  });

  it("削除済み・サーバーにないカテゴリを消しても、何もしない(番号も進めない)", async () => {
    const id = newId();
    await put(id, "消す");
    await remove(id);
    const since = await categoriesSeq();
    await remove(id);
    await remove(newId());
    expect(await pull(since)).toEqual({ categories: [], seq: since });
  });
});

describe("受け付ける値", () => {
  const category: CategoryInput = { name: "名前", position: 0, createdAt: 1, updatedAt: 1 };

  async function expectInvalid(res: Response): Promise<void> {
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  }

  it("ID が UUID でなければ 400(PUT・DELETE とも)", async () => {
    await expectInvalid(await putRaw("not-a-uuid", category));
    await expectInvalid(await callApi("/categories/not-a-uuid", { method: "DELETE" }));
  });

  it("since が数字でなければ 400", async () => {
    await expectInvalid(await callApi("/categories?since=abc"));
  });

  it("名前は上限ちょうどまで受け付け、1文字でも超えたら 400", async () => {
    const name = "あ".repeat(MAX_CATEGORY_NAME_LENGTH);
    expect((await putRaw(newId(), { ...category, name })).status).toBe(204);
    await expectInvalid(await putRaw(newId(), { ...category, name: `${name}あ` }));
  });

  it.each([
    ["空", ""],
    ["空白・改行だけ", " \n　"],
    ["文字でない", 1],
    ["ない", undefined],
  ])("名前が%sなら 400", async (_, name) => {
    await expectInvalid(await putRaw(newId(), { ...category, name }));
  });

  it.each(["position", "createdAt", "updatedAt"])("%s は 0 から受け付ける", async (key) => {
    expect((await putRaw(newId(), { ...category, [key]: 0 })).status).toBe(204);
  });

  it.each([
    ["position", "負の数", -1],
    ["position", "小数", 1.5],
    ["position", "ない", undefined],
    ["createdAt", "負の数", -1],
    ["createdAt", "ない", undefined],
    ["updatedAt", "負の数", -1],
    ["updatedAt", "ない", undefined],
  ])("%s が%sなら 400", async (key, _, value) => {
    await expectInvalid(await putRaw(newId(), { ...category, [key]: value }));
  });

  it("サインインしていなければ 401", async () => {
    const res = await exports.default.fetch("https://meep.test/api/app/categories", {
      headers: currentBuild,
    });
    expect(res.status).toBe(401);
  });
});
