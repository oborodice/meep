import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../index";
import { signIn, newId } from "../test/api";
import { put as putCategory, remove as removeCategory } from "../test/categories";
import { find, memosSeq, save, remove } from "../test/memos";
import type { ExternalMemo, ExternalMemosResponse } from "./memos";

// メモとカテゴリは、画面用の API(サインインした端末)で入れ、外部用の API で取得する
beforeAll(signIn);

const withToken = { authorization: `Bearer ${env.API_TOKEN}` };

// 外部用のメモの API(/api/v1/memos の下)を呼ぶ。token: false なら、専用トークンを付けない
function fetchMemos(
  path = "",
  { token = true, ...init }: RequestInit & { token?: boolean } = {},
): Promise<Response> {
  return exports.default.fetch(`https://meep.test/api/v1/memos${path}`, {
    ...init,
    headers: token ? withToken : {},
  });
}

function deleteMemo(id: string): Promise<Response> {
  return fetchMemos(`/${id}`, { method: "DELETE" });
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

// 一覧を1回取得する間に、D1 が読んだ行の数。
// 応答からは分からないため、読んだ行を数える D1 を渡して、Worker の fetch を直接呼ぶ。
// Drizzle の読み方(raw)は行の数を返さないため、同じ文を run でも動かし、そちらの数だけを足す
async function rowsReadByList(): Promise<number> {
  let rowsRead = 0;
  const DB = {
    prepare: (query: string) => ({
      bind: (...params: unknown[]) => ({
        raw: async () => {
          const statement = env.DB.prepare(query).bind(...params);
          const { meta } = await statement.run();
          rowsRead += meta.rows_read;
          return statement.raw();
        },
      }),
    }),
  };
  const res = await worker.fetch(
    new Request("https://meep.test/api/v1/memos", { headers: withToken }),
    { ...env, DB },
  );
  expect(res.status).toBe(200);
  return rowsRead;
}

describe("GET /api/v1/memos", () => {
  // D1 の無料枠は、読んだ行で数えるため。並べ直すと、並べる行も、読んだ行として数えられる
  it("メモの行は、返す分だけを読む(ゴミ箱・削除したメモの行は読まず、並べ直しもしない)", async () => {
    // 今あるメモがなくても1行と数えられるため、先に1件入れておく
    await save(newId(), "前からあるメモ");
    const before = await rowsReadByList();

    const deleted = newId();
    await save(newId(), "残す");
    await save(newId(), "ゴミ箱", { trashedAt: 5 });
    await save(deleted, "削除");
    await remove(deleted);

    expect(await rowsReadByList()).toBe(before + 1);
  });

  it("専用トークンがなければ 401(入り口の確かめを通る)", async () => {
    const res = await fetchMemos("", { token: false });
    expect(res.status).toBe(401);
  });

  it("メモを、外部用の形で返す(時刻はミリ秒・カテゴリは ID と名前・画像の一覧)", async () => {
    const [id, categoryId, imageId] = [newId(), newId(), newId()];
    await putCategory(categoryId, "買い物");
    const images = [{ id: imageId, width: 40, height: 30, type: "image/webp" as const }];
    await save(id, "本文", { createdAt: 10, updatedAt: 20, categoryId, images });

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
    await save(kept, "残す");
    await save(trashed, "ゴミ箱", { trashedAt: 5 });
    await save(deleted, "削除");
    await remove(deleted);

    expect(only(await getMemos(), [kept, trashed, deleted]).map((m) => m.id)).toEqual([kept]);
  });

  it("書いた順(古い順)に並べる", async () => {
    const [a, b, c] = [newId(), newId(), newId()];
    await save(a, "a", { createdAt: 300 });
    await save(b, "b", { createdAt: 100 });
    await save(c, "c", { createdAt: 200 });

    expect(only(await getMemos(), [a, b, c]).map((m) => m.id)).toEqual([b, c, a]);
  });

  it("書いた時刻が同じなら、ID の順", async () => {
    const [a, b] = [newId(), newId()].toSorted();
    await save(b, "b", { createdAt: 50 });
    await save(a, "a", { createdAt: 50 });

    expect(only(await getMemos(), [a, b]).map((m) => m.id)).toEqual([a, b]);
  });

  it("未分類と、消えたカテゴリのメモは、category が null", async () => {
    const [plain, orphan, gone] = [newId(), newId(), newId()];
    await putCategory(gone, "消す");
    await removeCategory(gone);
    await save(plain, "未分類");
    await save(orphan, "消えたカテゴリ", { categoryId: gone });
    // 消えたカテゴリに入れたメモはゴミ箱に入るため、戻して、消えたカテゴリのままのメモにする(ゴミ箱から戻したときと同じ)
    await save(orphan, "消えたカテゴリ", { categoryId: gone, changed: ["trashedAt"] });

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
    await save(inC1, "c1", { createdAt: 1, categoryId: c1 });
    await save(inC2, "c2", { createdAt: 2, categoryId: c2 });
    await save(plain, "未分類", { createdAt: 3 });
    await save(orphan, "消えたカテゴリ", { createdAt: 4, categoryId: gone });
    // 消えたカテゴリに入れたメモはゴミ箱に入るため、戻して、消えたカテゴリのままのメモにする(ゴミ箱から戻したときと同じ)
    await save(orphan, "消えたカテゴリ", {
      createdAt: 4,
      categoryId: gone,
      changed: ["trashedAt"],
    });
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

  it("2回付ければ 400(どちらで絞るか決められないため)", async () => {
    expect((await fetchMemos("?category=none&category=none")).status).toBe(400);
  });

  it.each([
    ["だけ", `?categroy=${c1}`],
    ["が、知っている名前と一緒にある", `?category=${c1}&limit=1`],
  ])("知らないパラメータ%sなら、全部を返さず、ほかと同じ形の 400", async (_, query) => {
    const res = await fetchMemos(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });

  it("ID でも none でもなければ、ほかと同じ形の 400", async () => {
    const res = await fetchMemos("?category=abc");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });
});

describe("DELETE /api/v1/memos/:id", () => {
  it("ゴミ箱に入れ(時刻はサーバの時計)、取得から外す。本文・時刻・カテゴリは変えない", async () => {
    const id = newId();
    await save(id, "本文", { createdAt: 10, updatedAt: 20 });

    const before = Date.now();
    expect((await deleteMemo(id)).status).toBe(204);
    const after = Date.now();

    expect(only(await getMemos(), [id])).toEqual([]);
    const trashed = await find(id);
    expect(trashed).toMatchObject({ body: "本文", createdAt: 10, updatedAt: 20, categoryId: null });
    expect(trashed?.trashedAt).toBeGreaterThanOrEqual(before);
    expect(trashed?.trashedAt).toBeLessThanOrEqual(after);
  });

  it("番号を振り、画面用の差分の受け取りで、ほかの端末に伝わる", async () => {
    const id = newId();
    await save(id, "本文");
    const seq = await memosSeq();

    await deleteMemo(id);
    expect(await memosSeq()).toBe(seq + 1);
  });

  it("もうゴミ箱にあれば、何もせず 204(ゴミ箱に入れた時刻も番号も変えない)", async () => {
    const id = newId();
    await save(id, "本文", { trashedAt: 5 });
    const seq = await memosSeq();

    expect((await deleteMemo(id)).status).toBe(204);
    expect((await find(id))?.trashedAt).toBe(5);
    expect(await memosSeq()).toBe(seq);
  });

  it("ない・削除したメモなら 404", async () => {
    const deleted = newId();
    await save(deleted, "削除");
    await remove(deleted);

    for (const id of [newId(), deleted]) {
      const res = await deleteMemo(id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Not Found" });
    }
  });

  it("ID の形でなければ、ほかと同じ形の 400", async () => {
    const res = await deleteMemo("not-a-uuid");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  });

  it("知らないパラメータがあれば、ほかと同じ形の 400 にし、ゴミ箱に入れない", async () => {
    const id = newId();
    await save(id, "本文");
    const res = await fetchMemos(`/${id}?dryRun=true`, { method: "DELETE" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
    expect((await find(id))?.trashedAt).toBeNull();
  });

  it("専用トークンがなければ 401", async () => {
    const id = newId();
    await save(id, "本文");
    const res = await fetchMemos(`/${id}`, { method: "DELETE", token: false });
    expect(res.status).toBe(401);
    expect((await find(id))?.trashedAt).toBeNull();
  });
});
