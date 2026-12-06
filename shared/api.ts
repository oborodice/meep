import type { Memo } from "./memo";

// サーバー(/api)の呼び方をここに集める。外と通信するのはこのファイルだけ(画面からも Service Worker からも使う)。
// 応答の扱い(成功・送り直し等)は呼び出し側が決めるため、Response をそのまま返す

// サーバーが 401(未ログイン・期限切れ)を返したことを表す。受け取った側は送り直しを止め、ログインを促す
export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized: login required");
    this.name = "UnauthorizedError";
  }
}

// サーバーから受け取るメモ。削除したメモは deletedAt に時刻が入る
export type RemoteMemo = Memo & { deletedAt: number | null };

// since より後に変わったメモを受け取る。返る seq は次の since。失敗したら投げる
export async function getMemos(since: number): Promise<{ memos: RemoteMemo[]; seq: number }> {
  const response = await fetch(`/api/memos?since=${since}`);
  if (response.status === 401) throw new UnauthorizedError();
  if (!response.ok) throw new Error(`Failed to fetch memos (${response.status})`);
  return response.json();
}

export function putMemo({ id, body, createdAt, updatedAt }: Memo): Promise<Response> {
  return fetch(`/api/memos/${id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, createdAt, updatedAt }),
  });
}

export function deleteMemo(id: string): Promise<Response> {
  return fetch(`/api/memos/${id}`, { method: "DELETE" });
}

// 合言葉でログインする。成功すると、サーバーが端末トークンを Cookie で渡す(以後のリクエストに自動で付く)
export function login(passphrase: string): Promise<Response> {
  return fetch("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ passphrase }),
  });
}
