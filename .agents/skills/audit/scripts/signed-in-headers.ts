// 画面を通さずに画面用の API を呼ぶスクリプトのための、サインインした端末のヘッダ
import { BUILD_HEADER, PASSPHRASE } from "./app.ts";
import { BUILD } from "./prepare.ts";

// startServer が出したサーバにサインインし、以後のリクエストに付けるヘッダ(版の名前と Cookie)を返す
export async function signedInHeaders(url: string): Promise<Record<string, string>> {
  const buildHeader = { [BUILD_HEADER]: BUILD };
  const response = await fetch(`${url}/api/app/auth/sign-in`, {
    method: "POST",
    body: JSON.stringify({ passphrase: PASSPHRASE }),
    headers: { ...buildHeader, "content-type": "application/json" },
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error(`Not signed in: ${response.status}`);
  return { ...buildHeader, cookie };
}
