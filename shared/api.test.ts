import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUILD_HEADER, BUILD_ID } from "./build";
import { useFakeTimeouts } from "./test/fake-timeouts";
import { memo, memoImage } from "./test/memo";
import {
  clearCache,
  deleteCategory,
  deleteMemo,
  getCategories,
  getImage,
  getMemos,
  signIn,
  signOut,
  putCategory,
  putImage,
  OutdatedError,
  patchMemo,
  pickFields,
  UnauthorizedError,
  waitsForUser,
  API_TIMEOUT_MS,
  LARGE_TIMEOUT_MS,
} from "./api";

// 通信(fetch)は差し替え、呼んだパス・送り方・送った中身と、応答の扱いを確かめる。
// 本物のサーバとのやり取りは、送る・受け取る処理の結合テストとサーバのテストで確かめている

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
});

// どの呼び出しにも付く、この画面の版の印
const BUILD = { [BUILD_HEADER]: BUILD_ID };

// 呼んだパスと、送り方(method・headers・body)。打ち切りの印(signal)は、「打ち切り」で確かめるため除く
function lastCall(): [string, RequestInit | undefined] {
  const [url, init] = fetchMock.mock.lastCall!;
  const { signal: _, ...rest } = init!;
  return [url as string, rest];
}

// 最後に送った中身を、JSON として読む
function sentJson(): unknown {
  return JSON.parse(lastCall()[1]!.body as string);
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}

describe("メモ", () => {
  it("受け取りは since を付けて読み、応答をそのまま返す", async () => {
    fetchMock.mockResolvedValue(json({ memos: [], seq: 7 }));
    expect(await getMemos(3)).toEqual({ memos: [], seq: 7 });
    expect(lastCall()).toEqual(["/api/app/memos?since=3", { headers: BUILD }]);
  });

  it("送るときは、ID をパスに、決まった項目と変えた項目の名前と変更の印を JSON で送る(ID は本文に入れない)", async () => {
    const m = memo("m1", "本文", { trashedAt: 5, categoryId: "c1", images: [memoImage("i1")] });
    const response = await patchMemo(m, ["body", "trashedAt"], "token");
    expect(response.status).toBe(200);
    const [url, init] = lastCall();
    expect(url).toBe("/api/app/memos/m1");
    expect(init).toMatchObject({
      method: "PATCH",
      headers: { "content-type": "application/json", ...BUILD },
    });
    expect(sentJson()).toEqual({
      body: "本文",
      createdAt: 1,
      updatedAt: 1,
      trashedAt: 5,
      categoryId: "c1",
      images: [memoImage("i1")],
      changed: ["body", "trashedAt"],
      changeToken: "token",
    });
  });

  it("渡した項目だけを抜き出す", () => {
    const m = memo("m1", "本文", { trashedAt: 5 });
    expect(pickFields(m, ["body", "trashedAt"])).toEqual({ body: "本文", trashedAt: 5 });
    expect(pickFields(m, [])).toEqual({});
  });

  it("削除は、ID のパスに DELETE を送る", async () => {
    await deleteMemo("m1");
    expect(lastCall()).toEqual(["/api/app/memos/m1", { method: "DELETE", headers: BUILD }]);
  });
});

describe("カテゴリ", () => {
  it("受け取りは since を付けて読み、応答をそのまま返す", async () => {
    fetchMock.mockResolvedValue(json({ categories: [], seq: 2 }));
    expect(await getCategories(1)).toEqual({ categories: [], seq: 2 });
    expect(lastCall()).toEqual(["/api/app/categories?since=1", { headers: BUILD }]);
  });

  it("送るときは、ID をパスに、決まった項目と変更の印だけを JSON で送る", async () => {
    const c = { id: "c1", name: "仕事", position: 2, createdAt: 3, updatedAt: 4 };
    await putCategory(c, "token");
    const [url, init] = lastCall();
    expect(url).toBe("/api/app/categories/c1");
    expect(init).toMatchObject({
      method: "PUT",
      headers: { "content-type": "application/json", ...BUILD },
    });
    expect(sentJson()).toEqual({
      name: c.name,
      position: c.position,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      changeToken: "token",
    });
  });

  it("削除は、ID のパスに DELETE を送る", async () => {
    await deleteCategory("c1");
    expect(lastCall()).toEqual(["/api/app/categories/c1", { method: "DELETE", headers: BUILD }]);
  });
});

describe("受け取りの失敗", () => {
  it("401 なら、サインインが要ると投げる", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    await expect(getMemos(0)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(getCategories(0)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("409 なら、この画面が古いと投げる", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 409 }));
    await expect(getMemos(0)).rejects.toBeInstanceOf(OutdatedError);
    await expect(getCategories(0)).rejects.toBeInstanceOf(OutdatedError);
  });

  it("ほかの失敗は、何を受け取れなかったかと状態の番号を添えて投げる", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    await expect(getMemos(0)).rejects.toThrow("Failed to fetch memos (500)");
    await expect(getCategories(0)).rejects.toThrow("Failed to fetch categories (500)");
  });
});

describe("画像", () => {
  it("置くときは、種類までのパスに、画像の中身をその形式で送る", async () => {
    const image = new Blob(["x"], { type: "image/webp" });
    await putImage("i1", "thumb", image);
    expect(lastCall()).toEqual([
      "/api/app/images/i1/thumb",
      { method: "PUT", headers: { "content-type": "image/webp", ...BUILD }, body: image },
    ]);
  });

  it("読むときは、中身を返す", async () => {
    fetchMock.mockResolvedValue(new Response(new Blob(["中身"], { type: "image/webp" })));
    const blob = await getImage("i1", "large");
    expect(lastCall()).toEqual(["/api/app/images/i1/large", { headers: BUILD }]);
    expect(await blob!.text()).toBe("中身");
  });

  it("まだサーバにない(404)なら、ないと返す", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await getImage("i1", "large")).toBeUndefined();
  });

  it("401 ならサインインが要る、409 なら画面が古いと投げ、ほかの失敗は画像の ID と種類を添えて投げる", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    await expect(getImage("i1", "large")).rejects.toBeInstanceOf(UnauthorizedError);
    fetchMock.mockResolvedValue(new Response(null, { status: 409 }));
    await expect(getImage("i1", "large")).rejects.toBeInstanceOf(OutdatedError);
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    await expect(getImage("i1", "thumb")).rejects.toThrow("Failed to fetch image i1/thumb (500)");
  });
});

it("サインインは、パスフレーズを JSON で POST する", async () => {
  await signIn("ひみつ");
  const [url, init] = lastCall();
  expect(url).toBe("/api/app/auth/sign-in");
  expect(init).toMatchObject({
    method: "POST",
    headers: { "content-type": "application/json", ...BUILD },
  });
  expect(sentJson()).toEqual({ passphrase: "ひみつ" });
});

it("サインアウトは、中身なしで POST する", async () => {
  await signOut();
  const [url, init] = lastCall();
  expect(url).toBe("/api/app/auth/sign-out");
  expect(init).toEqual({ method: "POST", headers: BUILD });
});

it("キャッシュを消させるときは、画面を閉じても続くように POST する", async () => {
  await clearCache();
  const [url, init] = lastCall();
  expect(url).toBe("/api/app/auth/clear-cache");
  expect(init).toEqual({ method: "POST", keepalive: true, headers: BUILD });
});

it.each([
  ["UnauthorizedError", UnauthorizedError],
  ["OutdatedError", OutdatedError],
])("%s は Error の一種で、記録に出したときに分かる名前を持つ", (name, ErrorClass) => {
  const error = new ErrorClass();
  expect(error.name).toBe(name);
  expect(error).toBeInstanceOf(Error);
});

it.each([
  ["サインインが要る(401)", new UnauthorizedError(), true],
  ["画面が古い(409)", new OutdatedError(), true],
  ["ほかの失敗", new Error("Failed to fetch memos (500)"), false],
])("%sは、利用者の操作を待つ失敗か: %s", (_, error, expected) => {
  expect(waitsForUser(error)).toBe(expected);
});

describe("打ち切り", () => {
  // 応えないサーバ。本物の fetch と同じく、打ち切られたら、その理由で失敗する
  function stall() {
    fetchMock.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
        }),
    );
  }

  it("応えないまま決まった時間が過ぎたら、通信の失敗として投げる(利用者の操作を待つ失敗にはしない)", async () => {
    useFakeTimeouts();
    stall();
    let error: unknown;
    const pending = signOut().catch((e: unknown) => (error = e));
    await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS - 1);
    expect(error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(error).toMatchObject({ name: "TimeoutError" });
    expect(waitsForUser(error)).toBe(false);
  });

  it("中身が大きくなりうる画像と受け取りは、遅い回線でも終えられるよう、ほかより長く待つ", async () => {
    useFakeTimeouts();
    stall();
    const image = new Blob(["x"], { type: "image/webp" });
    const results: string[] = [];
    const calls = [
      putImage("i1", "large", image).catch(() => results.push("put")),
      getImage("i1", "large").catch(() => results.push("get")),
      getMemos(0).catch(() => results.push("memos")),
      getCategories(0).catch(() => results.push("categories")),
    ];
    await vi.advanceTimersByTimeAsync(LARGE_TIMEOUT_MS - 1);
    expect(results).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all(calls);
    expect(results.toSorted()).toEqual(["categories", "get", "memos", "put"]);
  });
});
