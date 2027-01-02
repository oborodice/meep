import { BUILD_HEADER, BUILD_ID, OUTDATED_STATUS } from "./build";
import type { Category } from "./category";
import { mergeImages, type ImageKind } from "./image";
import type { Memo } from "./memo";
import { MINUTE_MS, SECOND_MS } from "./time";

// サーバの画面用の API(/api/app)の呼び方をここに集める。外と通信するのはこのファイルだけ(画面からも Service Worker からも使う)。
// 受け取り(getChanges 等)は、中身を返し、失敗したら投げる。
// 送る・サインイン・サインアウトは、応答の扱い(成功・送り直し等)を呼び出し側が決めるため、Response をそのまま返す

// 画面用の API のパスの頭(外部用の /api/v1 とは分ける)
export const APP_API = "/api/app";

// サーバが 401(未サインイン・期限切れ)を返したことを表す。受け取った側は送り直しを止め、サインインを促す
export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized: sign-in required");
    this.name = "UnauthorizedError";
  }
}

// サーバが 409(この画面が古い。shared/build.ts)を返したことを表す。
// 受け取った側は送り直しを止め(送信待ちは残す)、新しい版にするよう促す
export class OutdatedError extends Error {
  constructor() {
    super("Outdated: reload to the new version");
    this.name = "OutdatedError";
  }
}

// 送り直しても直らず、利用者の操作(サインイン・更新)を待つ失敗か。待つ間は、失敗として記録・送り直しをしない
export function waitsForUser(error: unknown): boolean {
  return error instanceof UnauthorizedError || error instanceof OutdatedError;
}

// 応答が、利用者の操作を待つ失敗なら投げる。サインインが要る(401)なら UnauthorizedError、画面が古い(409)なら OutdatedError
export function throwIfWaitsForUser(response: Response): void {
  if (response.status === 401) throw new UnauthorizedError();
  if (response.status === OUTDATED_STATUS) throw new OutdatedError();
}

// 応答を待つ長さ(本文を読み終えるまで)。過ぎたら通信の失敗として投げ、送り直しに任せる。
// 回線を切り替えた直後等に、成功も失敗もしないまま止まった通信が、送るロック(send.ts)を持ち続けて、
// どのタブも Service Worker も同期できず、サインアウトも終わらなくなるのを防ぐため。
// 送る・消す等は中身が小さく、サーバもすぐ応えるため、遅い回線でも十分に間に合う長さにする
// (受け取りでは、応答が始まるまでの長さに使う。短くするときは、getChanges の注意も見る)
export const API_TIMEOUT_MS = 30 * SECOND_MS;
// 中身が大きくなりうるもの(画像と、受け取り)は長くする。画像は、大きい画像の上限(2MB。image.ts)を遅いモバイル回線(数百 kbps)で
// 送り切れる長さ。受け取りは、1ページ(worker/app/changes.ts の MEMOS_PER_PAGE)ずつでも、本文が長いと大きくなるため、毎回打ち切られて受け取れなくならないように
export const LARGE_TIMEOUT_MS = 2 * MINUTE_MS;

// 画面用の API を呼ぶ(path は /api/app より後)。どの呼び出しにも、この画面の版の印を付け、timeoutMs で打ち切る。
// startTimeoutMs を渡すと、応答が始まるのは、そこまでしか待たない
async function call(
  path: string,
  init: Omit<RequestInit, "headers" | "signal"> & { headers?: Record<string, string> } = {},
  timeoutMs = API_TIMEOUT_MS,
  startTimeoutMs = timeoutMs,
): Promise<Response> {
  const controller = new AbortController();
  // ms 後に TimeoutError で止める。AbortSignal.timeout と同じだが、テストの偽の時計(setTimeout)で進められるよう自前で作る
  const abortAfter = (ms: number) =>
    setTimeout(
      () => controller.abort(new DOMException(`Request timed out after ${ms} ms`, "TimeoutError")),
      ms,
    );
  abortAfter(timeoutMs);
  const starting = abortAfter(startTimeoutMs);
  try {
    return await fetch(`${APP_API}${path}`, {
      ...init,
      headers: { ...init.headers, [BUILD_HEADER]: BUILD_ID },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(starting);
  }
}

function callJson(path: string, method: string, body: unknown): Promise<Response> {
  return call(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// API で受け渡す形。サーバ(worker/)も、返す値・受け取る形がこれに合うかを型チェックで確かめる(satisfies)

// サーバから受け取る形(メモ・カテゴリ)。削除したものは deletedAt に時刻が入る
export type Remote<T> = T & { deletedAt: number | null };

export type RemoteMemo = Remote<Memo>;

// メモの追加・編集(PATCH /api/app/memos/:id)で送る、メモの項目
export type MemoField = Exclude<keyof Memo, "id">;

// その名前(全部)。Memo に足した項目を書き忘れると、変えても送られず、次の受け取りでサーバの値に戻るため、
// 足りなければ型チェックが止まるように、並び([])ではなく、名前ごとの形(Record)で書く
export const MEMO_FIELDS = Object.keys({
  body: true,
  createdAt: true,
  updatedAt: true,
  trashedAt: true,
  categoryId: true,
  images: true,
} satisfies Record<MemoField, true>) as readonly MemoField[];

// メモ(と送る形)から、渡した項目だけを抜き出す(変えた項目だけを書き換えるため)
export function pickFields<T extends MemoInput>(
  memo: T,
  fields: Iterable<MemoField>,
): Partial<Pick<T, MemoField>> {
  return Object.fromEntries(Array.from(fields, (field) => [field, memo[field]]));
}

// 送るメモの項目
export type MemoInput = Pick<Memo, MemoField>;

// メモの、変えた項目の名前(changed)。images を変えたなら、付けた・外した画像の ID(imageIds)も持つ(付けたか外したかは、メモの今の一覧にあるかで決まる)。
// images があるのに imageIds がなければ、一覧を丸ごと変えたことにする(imageIds を知らない v0.2.0 までの版が、送信待ちに残した変更)
export type MemoChanges = { changed: readonly MemoField[]; imageIds?: readonly string[] };

// メモ(memo)に、ほかで変えたメモ(from)の、変えた項目だけを重ねる。画像は、変えた画像だけを反映する(mergeImages)
export function withChanges(memo: Memo, from: Memo, { changed, imageIds }: MemoChanges): Memo {
  const next = { ...memo, ...pickFields(from, changed) };
  return changed.includes("images") && imageIds
    ? { ...next, images: mergeImages(memo.images, from.images, imageIds) }
    : next;
}

// メモの追加・編集で送る形。項目は全部送り、変えた項目(MemoChanges)を添える。
// サーバは、まだないメモなら全部の項目で作り、あれば変えた項目だけを書き換える
// (本文を触らない操作(ゴミ箱に入れる等)で、古い本文を送って、ほかの端末で直した本文を消さないように)
export type MemoPatch = MemoInput & MemoChanges & ChangeToken;

// メモ・カテゴリの変更に添える、変更ごとに違う印(UUID)。送り直すときは、同じ印で送る。
// サーバは、もう書いた変更の送り直しなら書かない(応答だけが失われた変更で、その後のほかの端末の変更を戻さないように)
export type ChangeToken = { changeToken: string };

// メモの追加・編集の応答。missingImages は、メモに付いているのに、サーバに置かれていない画像の ID。
// 端末は、これを送り直す(画像を送った後、メモが届くまでに日がたつと、サーバの掃除(worker/image-cleanup.ts)が、
// どのメモにも付いていない画像として消すため)
export type MemoPatchResponse = { missingImages: string[] };

export type RemoteCategory = Remote<Category>;

// どの番号まで受け取ったか(メモとカテゴリで別に覚える)
type Since = { categories: number; memos: number };

// 変更の受け取り(GET /api/app/changes)で返る形。categoriesSeq・memosSeq は次に受け取るときの since。
// メモを1度に返す数には上限があり、more は、上限まで返し、続きが残っているかもしれないか。カテゴリは、変わったものがいつも全部返る
export type ChangesResponse = {
  categories: RemoteCategory[];
  categoriesSeq: number;
  memos: RemoteMemo[];
  memosSeq: number;
  more: boolean;
};

// カテゴリの追加・変更(PUT /api/app/categories/:id)で送る形
export type CategoryInput = Omit<Category, "id"> & ChangeToken;

// サインイン(POST /api/app/auth/sign-in)で送る形
export type SignInInput = { passphrase: string };

// 失敗が続いてサインインを止めているときに、サーバが 429 に付ける本文。
// 429 は、1日のリクエストの上限を超えたときに Cloudflare も返すため、画面はこの本文で見分ける
export const SIGN_IN_LOCKED_BODY = { error: "Too many failed attempts" } as const;

// 受け取りに失敗していたら投げる。利用者の操作を待つ失敗は throwIfWaitsForUser のとおり、ほかの失敗は what を添えて投げる
function throwIfFailed(response: Response, what: string): void {
  throwIfWaitsForUser(response);
  if (!response.ok) throw new Error(`Failed to fetch ${what} (${response.status})`);
}

// since より後に変わったカテゴリとメモを、1ページ受け取る。続きは、返る番号を次の since にして受け取る。失敗したら投げる。
// 応答が始まらなければ、LARGE_TIMEOUT_MS を待たずに API_TIMEOUT_MS で打ち切る。
// サーバは中身が大きくてもすぐ応え始めるため、始まらないのは、ほとんどが、遅いのではなく、止まった通信のため
// (待つ間は、送ることもできない。受け取りも送るロックの中で行うため。send.ts)。
// 遅い回線で画像も読んでいると、始まりも遅れるため、もっと短くするなら、そのときの長さを測ってから
export async function getChanges(since: Since): Promise<ChangesResponse> {
  const response = await call(
    `/changes?categoriesSince=${since.categories}&memosSince=${since.memos}`,
    {},
    LARGE_TIMEOUT_MS,
    API_TIMEOUT_MS,
  );
  throwIfFailed(response, "changes");
  return response.json();
}

// メモを送る。changes は、変えた項目(サーバは、すでにあるメモでは、この項目だけを書き換える)。
// 成功すると 200 で、本文は MemoPatchResponse(置かれていない画像)
export function patchMemo(
  { id, body, createdAt, updatedAt, trashedAt, categoryId, images }: Memo,
  { changed, imageIds }: MemoChanges,
  changeToken: string,
): Promise<Response> {
  return callJson(`/memos/${id}`, "PATCH", {
    body,
    createdAt,
    updatedAt,
    trashedAt,
    categoryId,
    images,
    changed,
    imageIds,
    changeToken,
  } satisfies MemoPatch);
}

export function deleteMemo(id: string): Promise<Response> {
  return call(`/memos/${id}`, { method: "DELETE" });
}

export function putCategory(
  { id, name, position, createdAt, updatedAt }: Category,
  changeToken: string,
): Promise<Response> {
  return callJson(`/categories/${id}`, "PUT", {
    name,
    position,
    createdAt,
    updatedAt,
    changeToken,
  } satisfies CategoryInput);
}

export function deleteCategory(id: string): Promise<Response> {
  return call(`/categories/${id}`, { method: "DELETE" });
}

// 画像(大きい画像かサムネイル)を置く。本文は画像の中身そのもの。形式は、画像(Blob)が持つ形式を Content-Type に付けて伝える
export function putImage(id: string, kind: ImageKind, image: Blob): Promise<Response> {
  return call(
    `/images/${id}/${kind}`,
    {
      method: "PUT",
      headers: { "content-type": image.type },
      body: image,
    },
    LARGE_TIMEOUT_MS,
  );
}

// 画像(大きい画像かサムネイル)を読む。まだサーバにない(ほかの端末で付けて、まだ届いていない。404)なら undefined。
// 失敗したら投げる(throwIfFailed)
export async function getImage(id: string, kind: ImageKind): Promise<Blob | undefined> {
  const response = await call(`/images/${id}/${kind}`, {}, LARGE_TIMEOUT_MS);
  if (response.status === 404) return undefined;
  throwIfFailed(response, `image ${id}/${kind}`);
  return response.blob();
}

// パスフレーズでサインインする。成功すると、サーバが端末トークンを Cookie で渡す(以後のリクエストに自動で付く)
export function signIn(passphrase: string): Promise<Response> {
  return callJson("/auth/sign-in", "POST", { passphrase } satisfies SignInInput);
}

// サインアウトする。サーバがこの端末の行と、端末トークンの Cookie を消す
export function signOut(): Promise<Response> {
  return call("/auth/sign-out", { method: "POST" });
}
