import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import type { MemoInput, MemosResponse } from "#shared/api";
import { MAX_BODY_LENGTH } from "#shared/memo";
import { loginCookie } from "./test/login";

let cookie: string;

// ログインして、端末トークンの Cookie を覚える(このファイルのテストは、どれもログインした端末から使う)
beforeAll(async () => {
  cookie = await loginCookie();
});

function api(path: string, init: RequestInit = {}): Promise<Response> {
  return exports.default.fetch(`https://jeep.test/api/memos${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...init.headers },
  });
}

// 送った中身をそのまま PUT し、応答を返す(受け付ける値を確かめるときは、これを直接使う)
function putRaw(id: string, body: unknown): Promise<Response> {
  return api(`/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

// 時刻は名前で渡す。省くと、書いた時刻は 1、直した時刻は書いた時刻と同じ、ゴミ箱には入っていない
async function put(
  id: string,
  body: string,
  { createdAt = 1, updatedAt = createdAt, trashedAt = null }: Partial<Omit<MemoInput, "body">> = {},
): Promise<void> {
  expect((await putRaw(id, { body, createdAt, updatedAt, trashedAt })).status).toBe(204);
}

async function remove(id: string): Promise<void> {
  const res = await api(`/${id}`, { method: "DELETE" });
  expect(res.status).toBe(204);
}

async function pull(since?: number): Promise<MemosResponse> {
  const res = await api(since === undefined ? "" : `?since=${since}`);
  expect(res.status).toBe(200);
  return res.json();
}

// 今の番号(次に受け取るときの since)
async function latestSeq(): Promise<number> {
  return (await pull()).seq;
}

// テストのファイルごとに D1 は分けられるが、ファイルの中のテスト同士は同じ D1 を使う。
// そのため、どのテストも新しい ID を使い、受け取った中から自分の ID だけを見る
function newId(): string {
  return crypto.randomUUID();
}

describe("差分の受け取り(GET)", () => {
  it("since を省くと、削除したものも含めて全件を返す", async () => {
    const [kept, deleted] = [newId(), newId()];
    await put(kept, "残す");
    await put(deleted, "消す");
    await remove(deleted);

    const { memos } = await pull();
    expect(memos.find((m) => m.id === kept)).toMatchObject({ body: "残す", deletedAt: null });
    expect(memos.find((m) => m.id === deleted)?.deletedAt).toEqual(expect.any(Number));
  });

  it("since より後に変わったメモだけを、変わった順に返す", async () => {
    const [a, b, c] = [newId(), newId(), newId()];
    await put(a, "a");
    const since = await latestSeq();
    await put(c, "c");
    await put(b, "b");

    const { memos, seq } = await pull(since);
    expect(memos.map((m) => m.id)).toEqual([c, b]);
    // 返す番号は、次に受け取るときの since に使える(続けて受け取ると、もう何も返らない)
    expect((await pull(seq)).memos).toEqual([]);
  });

  it("変わったものがなければ空で、番号は since のまま", async () => {
    const since = await latestSeq();
    expect(await pull(since)).toEqual({ memos: [], seq: since });
  });

  it("メモの形は画面の Memo と同じ名前で、中の番号(seq)は出さない", async () => {
    const id = newId();
    const since = await latestSeq();
    await put(id, "形", { createdAt: 10, updatedAt: 20 });

    const { memos } = await pull(since);
    expect(memos).toEqual([
      { id, body: "形", createdAt: 10, updatedAt: 20, trashedAt: null, deletedAt: null },
    ]);
  });
});

describe("追加と編集(PUT)", () => {
  it("編集すると、本文と更新時刻を上書きし、作成時刻は最初のまま", async () => {
    const id = newId();
    await put(id, "最初", { createdAt: 100 });
    await put(id, "編集", { createdAt: 999, updatedAt: 200 });

    const memo = (await pull()).memos.find((m) => m.id === id);
    expect(memo).toMatchObject({ body: "編集", createdAt: 100, updatedAt: 200 });
  });

  // オフラインで書いて、送る前にゴミ箱に入れると、送信待ちは1件にまとまり、初めからゴミ箱に入って届く
  it("初めて届いたメモがゴミ箱に入っていても、そのまま保存する", async () => {
    const id = newId();
    const since = await latestSeq();
    await put(id, "本文", { trashedAt: 300 });
    expect((await pull(since)).memos).toMatchObject([{ id, trashedAt: 300 }]);
  });

  it("ゴミ箱に入れる・戻すも上書きで、差分で伝わる", async () => {
    const id = newId();
    await put(id, "本文");
    const since = await latestSeq();
    await put(id, "本文", { updatedAt: 2, trashedAt: 300 });
    expect((await pull(since)).memos).toMatchObject([{ id, trashedAt: 300 }]);

    const trashed = await latestSeq();
    await put(id, "本文", { updatedAt: 3 });
    expect((await pull(trashed)).memos).toMatchObject([{ id, trashedAt: null }]);
  });

  it("編集も差分で伝わる", async () => {
    const id = newId();
    await put(id, "最初");
    const since = await latestSeq();
    await put(id, "編集");

    const { memos } = await pull(since);
    expect(memos).toMatchObject([{ id, body: "編集" }]);
  });

  it("同じ内容を何度送っても、1件のまま(送り直しで重複しない)", async () => {
    const id = newId();
    await put(id, "同じ");
    await put(id, "同じ");

    const { memos } = await pull();
    expect(memos.filter((m) => m.id === id)).toHaveLength(1);
  });

  // 決めた動き。本文が変わったかは確かめず、送り直しでも番号を進める(ほかの端末が同じ内容をもう一度受け取るだけで害はない)
  it("同じ内容を送り直しても番号は進み、差分にもう一度出る", async () => {
    const id = newId();
    await put(id, "同じ");
    const since = await latestSeq();
    await put(id, "同じ");

    const { memos, seq } = await pull(since);
    expect(memos.map((m) => m.id)).toEqual([id]);
    expect(seq).toBeGreaterThan(since);
  });

  it("端末の時刻(updatedAt)が古くても、サーバーに後から届いた方を採用する", async () => {
    const id = newId();
    await put(id, "新しい編集", { updatedAt: 2000 });
    await put(id, "古い編集", { updatedAt: 1000 });

    const memo = (await pull()).memos.find((m) => m.id === id);
    expect(memo).toMatchObject({ body: "古い編集", updatedAt: 1000 });
  });
});

describe("削除(DELETE)", () => {
  it("削除の印が付き、差分で伝わる", async () => {
    const id = newId();
    await put(id, "消す");
    const since = await latestSeq();
    await remove(id);

    const { memos } = await pull(since);
    expect(memos).toMatchObject([{ id, body: "消す" }]);
    expect(memos[0].deletedAt).toEqual(expect.any(Number));
  });

  it("削除の時刻は、サーバーの時計で付ける", async () => {
    const id = newId();
    await put(id, "消す");
    const before = Date.now();
    await remove(id);
    const after = Date.now();

    const memo = (await pull()).memos.find((m) => m.id === id);
    expect(memo?.deletedAt).toBeGreaterThanOrEqual(before);
    expect(memo?.deletedAt).toBeLessThanOrEqual(after);
  });

  it("削除を優先する: 削除した後に届いた編集では、生き返らず、差分にも出ない", async () => {
    const id = newId();
    await put(id, "消す");
    await remove(id);
    const since = await latestSeq();
    await put(id, "生き返らせたい");

    expect((await pull(since)).memos).toEqual([]);
    const memo = (await pull()).memos.find((m) => m.id === id);
    expect(memo).toMatchObject({ body: "消す", deletedAt: expect.any(Number) });
  });

  it("削除済みのメモをもう一度消しても、何もしない(削除の時刻も変えない)", async () => {
    const id = newId();
    await put(id, "消す");
    await remove(id);
    const first = (await pull()).memos.find((m) => m.id === id)?.deletedAt;
    const since = await latestSeq();
    await remove(id);

    expect((await pull(since)).memos).toEqual([]);
    expect((await pull()).memos.find((m) => m.id === id)?.deletedAt).toBe(first);
  });

  it("サーバーにないメモを消しても、何もしない", async () => {
    const id = newId();
    const since = await latestSeq();
    await remove(id);

    expect((await pull(since)).memos).toEqual([]);
    expect((await pull()).memos.find((m) => m.id === id)).toBeUndefined();
  });
});

describe("受け付ける値", () => {
  const memo = { body: "本文", createdAt: 1, updatedAt: 1, trashedAt: null };

  async function expectInvalid(res: Response): Promise<void> {
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
  }

  it("ID が UUID でなければ 400(PUT・DELETE とも)", async () => {
    await expectInvalid(await putRaw("not-a-uuid", memo));
    await expectInvalid(await api("/not-a-uuid", { method: "DELETE" }));
  });

  it.each([
    ["数字でない", "abc"],
    ["負の数", "-1"],
    ["小数", "1.5"],
  ])("since が%sなら 400", async (_, since) => {
    await expectInvalid(await api(`?since=${since}`));
  });

  // 決めた動き。数字に直す処理が空の文字を 0 にするため、全件を返す(害はないため、そのままにする)
  it("since が空なら、省いたときと同じく全件を返す", async () => {
    const res = await api("?since=");
    expect(res.status).toBe(200);
    const { memos } = await res.json<MemosResponse>();
    expect(memos).toEqual((await pull()).memos);
  });

  it("本文は上限ちょうどまで受け付け、1文字でも超えたら 400", async () => {
    expect((await putRaw(newId(), { ...memo, body: "a".repeat(MAX_BODY_LENGTH) })).status).toBe(
      204,
    );
    await expectInvalid(await putRaw(newId(), { ...memo, body: "a".repeat(MAX_BODY_LENGTH + 1) }));
  });

  // 決めた動き。画面は空のメモを送らずに消すが、古い画面や送信待ちに残った編集から届いても害はないため、そのまま保存する
  it("本文が空でも受け付ける", async () => {
    expect((await putRaw(newId(), { ...memo, body: "" })).status).toBe(204);
  });

  it.each([
    ["文字でない", 1],
    ["ない", undefined],
  ])("本文が%sなら 400", async (_, body) => {
    await expectInvalid(await putRaw(newId(), { ...memo, body }));
  });

  it("知らない項目は無視する(端末から番号や削除の印は書き換えられない)", async () => {
    const id = newId();
    const since = await latestSeq();
    expect((await putRaw(id, { ...memo, seq: 999_999, deletedAt: 5 })).status).toBe(204);

    expect((await pull(since)).memos).toEqual([{ id, ...memo, deletedAt: null }]);
    // 送った番号が使われていれば、その番号の直前からの差分に出る
    expect((await pull(999_998)).memos).toEqual([]);
  });

  it.each(["createdAt", "updatedAt", "trashedAt"])("%s は 0 から受け付ける", async (key) => {
    expect((await putRaw(newId(), { ...memo, [key]: 0 })).status).toBe(204);
  });

  it.each([
    ["createdAt", "負の数", -1],
    ["createdAt", "小数", 1.5],
    ["createdAt", "文字", "1"],
    ["createdAt", "ない", undefined],
    ["updatedAt", "負の数", -1],
    ["updatedAt", "小数", 1.5],
    ["updatedAt", "文字", "1"],
    ["updatedAt", "ない", undefined],
    ["trashedAt", "負の数", -1],
    ["trashedAt", "小数", 1.5],
    ["trashedAt", "文字", "1"],
    ["trashedAt", "ない", undefined],
  ])("%s が%sなら 400", async (key, _, value) => {
    await expectInvalid(await putRaw(newId(), { ...memo, [key]: value }));
  });
});
