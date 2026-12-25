// サーバに送って測る、リクエストの一覧。server-usage.worker.ts(D1 と R2)と server-cpu.ts(CPU の時間)が、同じものを送る。
// worker/ のテストでも動くため、Node.js の機能は使わない
import { IMAGE_KINDS, type ImageKind } from "#shared/image";
import type { Usage } from "../../audit/scripts/usage.ts";
import { categoryId, FIRST_NOT_USED, imageId, memoId, type Row } from "./large-data.ts";

// どの守りを通すか。app は端末の Cookie と版の印、v1 は外部用のトークン
export type Api = "app" | "v1";
export type Sent = {
  path: string;
  method?: string;
  body?: string | Uint8Array<ArrayBuffer>;
  type?: string;
};
export type Measured = {
  name: string;
  api: Api;
  // n は何回目か(0から)。同じリクエストを続けて送っても、毎回同じだけの仕事になるように、相手を変える
  request: (n: number) => Sent;
};

// 書き込みの相手にするメモ。後ろの種類が、前の種類の変えたメモを使わないように離す
const RUNS = 10;
const target = (kind: number, n: number) => memoId(kind * RUNS + n);

const JSON_TYPE = "application/json";
const send = (method: string, body: object) => ({
  method,
  type: JSON_TYPE,
  body: JSON.stringify(body),
});

function patch(id: string, changed: string[], fields: object = {}) {
  const memo = { body: "直した", createdAt: 1, updatedAt: 2, trashedAt: null, categoryId: null };
  const changeToken = crypto.randomUUID();
  const body = { ...memo, images: [], ...fields, changed, changeToken };
  return { path: `/api/app/memos/${id}`, ...send("PATCH", body) };
}

// WebP の頭だけを付けた、中身のない画像
function image(size: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("RIFF    WEBP"));
  return bytes;
}

const imagePath = (id: string, kind: ImageKind) => `/api/app/images/${id}/${kind}`;
const putImage = (path: string, size: number): Sent => ({
  path,
  method: "PUT",
  type: "image/webp",
  body: image(size),
});

// 送って測る画像の大きさ(バイト)
const IMAGE_BYTES = 200_000;

// last は、サーバにある一番新しい番号(seq)。読むだけのものを先に並べ、書いた分が数に入らないようにする。
// passphrase は、サインインに使うもの
export function measuredRequests(last: number, passphrase: string): Measured[] {
  const get = (name: string, api: Api, path: string): Measured => ({
    name,
    api,
    request: () => ({ path }),
  });
  const change = (name: string, request: Measured["request"]): Measured => ({
    name,
    api: "app",
    request,
  });
  const largePath = (n: number) => imagePath(imageId(FIRST_NOT_USED + n), "large");
  return [
    get("pull memos, nothing new", "app", `/api/app/memos?since=${last}`),
    get("pull categories, nothing new", "app", `/api/app/categories?since=${last}`),
    get("pull memos, one changed", "app", `/api/app/memos?since=${last - 1}`),
    get("pull memos, a new device's first page", "app", "/api/app/memos?since=0"),
    get("pull categories, a new device", "app", "/api/app/categories?since=0"),
    get("v1: list the memos", "v1", "/api/v1/memos"),
    get("v1: list one category", "v1", `/api/v1/memos?category=${categoryId(1)}`),
    change("sign in", () => ({ path: "/api/app/auth/sign-in", ...send("POST", { passphrase }) })),
    change("add a memo", (n) =>
      patch(memoId(FIRST_NOT_USED + n), ["body", "createdAt", "updatedAt", "categoryId"], {
        categoryId: categoryId(1),
      }),
    ),
    change("edit a memo", (n) => patch(target(0, n), ["body", "updatedAt"])),
    change("attach an image", (n) =>
      patch(target(1, n), ["images", "updatedAt"], {
        images: [
          { id: imageId(FIRST_NOT_USED + n), width: 1600, height: 1200, type: "image/webp" },
        ],
      }),
    ),
    change("delete a memo for good", (n) => ({
      path: `/api/app/memos/${target(2, n)}`,
      method: "DELETE",
    })),
    change("rename a category", (n) => ({
      path: `/api/app/categories/${categoryId(1)}`,
      ...send("PUT", {
        name: `仕事${n}`,
        position: 1,
        createdAt: 1,
        updatedAt: 2,
        changeToken: crypto.randomUUID(),
      }),
    })),
    change("send an image", (n) => putImage(largePath(n), IMAGE_BYTES)),
    change("read an image", (n) => ({ path: largePath(n) })),
    {
      name: "v1: trash a memo",
      api: "v1",
      request: (n) => ({ path: `/api/v1/memos/${target(3, n)}`, method: "DELETE" }),
    },
  ];
}

// 受け付けられる、一番小さい画像
const SMALLEST_IMAGE_BYTES = 12;
// 一度に送る画像の数
const AT_ONCE = 20;

// メモの画像を、どれも小さい中身で R2 に置く。毎日の定期処理が、置いてある画像を全て見に行くため、その前に呼ぶ
export async function putImages(
  memos: Row[],
  put: (sent: Sent) => Promise<Response>,
): Promise<void> {
  const images = memos.flatMap((row) => JSON.parse(String(row.images)) as { id: string }[]);
  const all = images.flatMap(({ id }) =>
    IMAGE_KINDS.map((kind) => putImage(imagePath(id, kind), SMALLEST_IMAGE_BYTES)),
  );
  for (let i = 0; i < all.length; i += AT_ONCE) {
    const answers = await Promise.all(all.slice(i, i + AT_ONCE).map(put));
    const refused = answers.find(({ ok }) => !ok);
    if (refused) throw new Error(`An image wasn't put: ${refused.status}`);
  }
}

// 送るときに、fetch や Request に渡すもの。guard は、守りを通るためのヘッダ
export const initOf = ({ method, body, type }: Sent, guard: Record<string, string>) => ({
  method,
  body,
  headers: { ...guard, ...(type && { "content-type": type }) },
});

// server-usage.worker.ts が数えたもの。bytes は、縮める前の応答の本文の大きさ
export type Counted = Usage & { name: string; memos: number; bytes: number };
// テストの出力の中で、数えたものを書いた行の頭
export const RESULT = "server-usage: ";
