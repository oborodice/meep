import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { logIn, newId } from "../test/api";
import { put as putCategory, remove as removeCategory } from "../test/categories";
import { put, remove } from "../test/memos";
import type { ExternalMemo, ExternalMemosResponse } from "./memos";

// メモとカテゴリは、画面用の API(ログインした端末)で入れ、外部用の API で取得する
beforeAll(logIn);

// 専用トークンを付けて、外部用のメモの取得を呼ぶ
function fetchMemos(query = ""): Promise<Response> {
  return exports.default.fetch(`https://jeep.test/api/v1/memos${query}`, {
    headers: { authorization: `Bearer ${env.API_TOKEN}` },
  });
}

async function getMemos(query = ""): Promise<ExternalMemo[]> {
  const res = await fetchMemos(query);
  expect(res.status).toBe(200);
  return ((await res.json()) as ExternalMemosResponse).memos;
}

// テストのファイルの中では D1 を共有するため、渡した ID のメモだけを、返った順に見る
function only(memos: ExternalMemo[], ids: string[]): ExternalMemo[] {
  return memos.filter((memo) => ids.includes(memo.id));
}

describe("GET /api/v1/memos", () => {
  it("専用トークンがなければ 401(入り口の確かめを通る)", async () => {
    const res = await exports.default.fetch("https://jeep.test/api/v1/memos");
    expect(res.status).toBe(401);
  });

  it("メモを、外部用の形で返す(時刻はミリ秒・カテゴリは ID と名前・画像の一覧)", async () => {
    const [id, categoryId, imageId] = [newId(), newId(), newId()];
    await putCategory(categoryId, "買い物");
    const images = [{ id: imageId, width: 40, height: 30, type: "image/webp" as const }];
    await put(id, "本文", { createdAt: 10, updatedAt: 20, categoryId, images });

    expect(only(await getMemos(), [id])).toEqual([
      {
        id,
        body: "本文",
        createdAt: 10,
        updatedAt: 20,
        category: { id: categoryId, name: "買い物" },
        images,
      },
    ]);
  });

  it("ゴミ箱のメモと、削除したメモは返さない", async () => {
    const [kept, trashed, deleted] = [newId(), newId(), newId()];
    await put(kept, "残す");
    await put(trashed, "ゴミ箱", { trashedAt: 5 });
    await put(deleted, "削除");
    await remove(deleted);

    expect(only(await getMemos(), [kept, trashed, deleted]).map((m) => m.id)).toEqual([kept]);
  });

  it("書いた順(古い順)に並べる", async () => {
    const [a, b, c] = [newId(), newId(), newId()];
    await put(a, "a", { createdAt: 300 });
    await put(b, "b", { createdAt: 100 });
    await put(c, "c", { createdAt: 200 });

    expect(only(await getMemos(), [a, b, c]).map((m) => m.id)).toEqual([b, c, a]);
  });

  it("書いた時刻が同じなら、ID の順", async () => {
    const [a, b] = [newId(), newId()].toSorted();
    await put(b, "b", { createdAt: 50 });
    await put(a, "a", { createdAt: 50 });

    expect(only(await getMemos(), [a, b]).map((m) => m.id)).toEqual([a, b]);
  });

  it("未分類と、消えたカテゴリのメモは、category が null", async () => {
    const [plain, orphan, gone] = [newId(), newId(), newId()];
    await putCategory(gone, "消す");
    await removeCategory(gone);
    await put(plain, "未分類");
    await put(orphan, "消えたカテゴリ", { categoryId: gone });

    const memos = only(await getMemos(), [plain, orphan]);
    expect(memos.map((m) => m.category)).toEqual([null, null]);
  });
});

describe("カテゴリで絞る", () => {
  const [c1, c2, gone] = [newId(), newId(), newId()];
  const [inC1, inC2, plain, orphan] = [newId(), newId(), newId(), newId()];
  const all = [inC1, inC2, plain, orphan];
  const ids = async (query: string) => only(await getMemos(query), all).map((memo) => memo.id);

  beforeAll(async () => {
    await putCategory(c1, "c1");
    await putCategory(c2, "c2");
    await putCategory(gone, "消す");
    await removeCategory(gone);
    await put(inC1, "c1", { createdAt: 1, categoryId: c1 });
    await put(inC2, "c2", { createdAt: 2, categoryId: c2 });
    await put(plain, "未分類", { createdAt: 3 });
    await put(orphan, "消えたカテゴリ", { createdAt: 4, categoryId: gone });
  });

  it("カテゴリの ID なら、そのカテゴリのメモだけ", async () => {
    expect(await ids(`?category=${c1}`)).toEqual([inC1]);
  });

  it("none なら、未分類と、消えたカテゴリのメモ", async () => {
    expect(await ids("?category=none")).toEqual([plain, orphan]);
  });

  it("消えたカテゴリ・知らないカテゴリの ID なら、空の一覧", async () => {
    expect(await ids(`?category=${gone}`)).toEqual([]);
    expect(await ids(`?category=${newId()}`)).toEqual([]);
  });

  it("省くと全部", async () => {
    expect(await ids("")).toEqual(all);
  });

  it("ID でも none でもなければ、ほかと同じ形の 400", async () => {
    const res = await fetchMemos("?category=abc");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });
});
