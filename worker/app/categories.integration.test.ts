import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { CategoryInput } from "#shared/api";
import { callApi, signIn, newId, onOtherDevice } from "../test/api";
import { currentBuild } from "../test/build";
import { categoriesSeq, find, pull, put, putRaw, remove } from "../test/categories";
import {
  find as findMemo,
  memosSeq,
  pull as pullMemos,
  remove as removeMemo,
  save as saveMemo,
} from "../test/memos";
import { expectInvalid } from "../test/responses";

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

  it("サーバが決める値(削除の印・番号)を送ってきても、書かない", async () => {
    const id = newId();
    const since = await categoriesSeq();
    const sent = { name: "名前", position: 0, createdAt: 1, updatedAt: 1 };
    await putRaw(id, { ...sent, deletedAt: 5, seq: since + 100 });
    await putRaw(id, { ...sent, deletedAt: 5, seq: since + 100 });
    expect(await pull(since)).toMatchObject({
      categories: [{ id, deletedAt: null }],
      seq: since + 2,
    });
  });
});

describe("応答が届かず、ほかの端末が変えた後に、同じ変更を送り直したとき", () => {
  const sent = { name: "送った", position: 0, createdAt: 1, updatedAt: 1 };
  const other = { name: "ほかの端末", position: 5, createdAt: 1, updatedAt: 2 };

  it.each([
    ["作った", false],
    ["変えた", true],
  ])("%sカテゴリを、ほかの端末が変えた値から戻さない", async (_, exists) => {
    const id = newId();
    if (exists) await put(id, "最初");
    const change = { ...sent, changeToken: newId() };
    await putRaw(id, change);
    await onOtherDevice(() => put(id, other.name, other));

    expect((await putRaw(id, change)).status).toBe(204);
    expect(await find(id)).toMatchObject(other);
  });
});

describe("削除(DELETE)", () => {
  it("削除の印を付ける。削除した後に届いた変更では生き返らず、削除をもう一度差分に出す", async () => {
    const id = newId();
    await put(id, "消す");
    await remove(id);
    const deleted = await find(id);
    expect(deleted?.deletedAt).toEqual(expect.any(Number));
    const since = await categoriesSeq();

    await put(id, "変更");
    expect(await find(id)).toEqual(deleted);
    expect((await pull(since)).categories).toEqual([deleted]);
  });

  it("削除の時刻は、サーバの時計で付ける", async () => {
    const id = newId();
    await put(id, "消す", { createdAt: 1 });
    const before = Date.now();
    await remove(id);
    const after = Date.now();

    const deletedAt = (await find(id))?.deletedAt;
    expect(deletedAt).toBeGreaterThanOrEqual(before);
    expect(deletedAt).toBeLessThanOrEqual(after);
  });

  it("削除済みのカテゴリを消しても、何もしない(番号も進めない)", async () => {
    const id = newId();
    await put(id, "消す");
    await remove(id);
    const since = await categoriesSeq();
    await remove(id);
    expect(await pull(since)).toEqual({ categories: [], seq: since });
  });

  it("サーバにないカテゴリを消すと、後から届いた作る変更でも出てこない", async () => {
    const id = newId();
    await remove(id);
    await put(id, "遅れて届いた");
    expect(await find(id)).toMatchObject({ name: "", deletedAt: expect.any(Number) });
  });
});

describe("削除するカテゴリの中のメモ", () => {
  it("ゴミ箱に入れ(時刻はサーバの時計)、1件ずつ別の番号で差分に出す。ほかのカテゴリ・未分類のメモは触らない", async () => {
    const [id, other] = [newId(), newId()];
    const [a, b, inOther, uncategorized] = [newId(), newId(), newId(), newId()];
    await put(id, "消す");
    await saveMemo(a, "A", { categoryId: id });
    await saveMemo(b, "B", { categoryId: id });
    await saveMemo(inOther, "ほか", { categoryId: other });
    await saveMemo(uncategorized, "未分類");
    const since = await memosSeq();
    const before = Date.now();
    await remove(id);
    const after = Date.now();

    const { memos, seq } = await pullMemos(since);
    expect(memos.map(({ id }) => id).sort()).toEqual([a, b].sort());
    for (const memo of memos) {
      expect(memo.trashedAt).toBeGreaterThanOrEqual(before);
      expect(memo.trashedAt).toBeLessThanOrEqual(after);
    }
    expect(seq).toBe(since + 3);
  });

  it("サーバにないカテゴリを消しても、その中のメモをゴミ箱に入れる", async () => {
    const [id, memo] = [newId(), newId()];
    await saveMemo(memo, "先に届いた", { categoryId: id });
    await remove(id);
    expect(await findMemo(memo)).toMatchObject({ trashedAt: expect.any(Number) });
  });

  it("後から変えたものも、番号が重ならない", async () => {
    const id = newId();
    const [a, b] = [newId(), newId()];
    await put(id, "消す");
    await saveMemo(a, "A", { categoryId: id });
    await saveMemo(b, "B", { categoryId: id });
    await remove(id);
    const since = await memosSeq();
    const next = newId();
    await saveMemo(next, "次");
    await put(newId(), "次のカテゴリ");

    expect((await pullMemos(since)).memos.map(({ id }) => id)).toEqual([next]);
    expect((await pull(since)).categories).toHaveLength(1);
  });

  it("もうゴミ箱にあるメモ・削除したメモは触らない", async () => {
    const id = newId();
    const [trashed, deleted] = [newId(), newId()];
    await put(id, "消す");
    await saveMemo(trashed, "ゴミ箱", { categoryId: id, trashedAt: 300 });
    await saveMemo(deleted, "削除", { categoryId: id });
    await removeMemo(deleted);
    const since = await memosSeq();
    await remove(id);

    expect((await pullMemos(since)).memos).toEqual([]);
    expect(await findMemo(trashed)).toMatchObject({ trashedAt: 300 });
  });

  it("削除済みのカテゴリをもう一度消しても、ゴミ箱から戻したメモは触らない", async () => {
    const id = newId();
    const memo = newId();
    await put(id, "消す");
    await saveMemo(memo, "戻す", { categoryId: id });
    await remove(id);
    await saveMemo(memo, "戻す", { categoryId: id, trashedAt: null, changed: ["trashedAt"] });
    const since = await memosSeq();
    await remove(id);

    expect((await pullMemos(since)).memos).toEqual([]);
    expect(await findMemo(memo)).toMatchObject({ trashedAt: null });
  });
});

describe("受け付ける値", () => {
  const category: Omit<CategoryInput, "changeToken"> = {
    name: "名前",
    position: 0,
    createdAt: 1,
    updatedAt: 1,
  };

  it("changeToken が UUID でなければ 400", async () => {
    await expectInvalid(await putRaw(newId(), { ...category, changeToken: "x" }));
    await expectInvalid(await putRaw(newId(), { ...category, changeToken: undefined }));
  });

  it("ID が UUID でなければ 400(PUT・DELETE とも)", async () => {
    await expectInvalid(await putRaw("not-a-uuid", category));
    await expectInvalid(await callApi("/categories/not-a-uuid", { method: "DELETE" }));
  });

  // 数字でないものは、数字に直す所で弾かれるため、負の数で確かめる
  it("since が負の数なら 400", async () => {
    await expectInvalid(await callApi("/categories?since=-1"));
  });

  // 名前の決まりの細かい所は、shared/category.test.ts で確かめる
  it.each([
    ["空白・改行だけ(認めない名前)", " \n　"],
    ["文字でない", 1],
    ["ない", undefined],
  ])("名前が%sなら 400", async (_, name) => {
    await expectInvalid(await putRaw(newId(), { ...category, name }));
  });

  // 時刻と ID の決まりの細かい所は、validate のテストで確かめている。ここは、それぞれに決まりを使っているか
  it("position は 0 から受け付ける", async () => {
    expect((await putRaw(newId(), { ...category, position: 0 })).status).toBe(204);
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
