// Meep の API の答えのうち、見出しを並べるもの。スキル audit-security の response-headers.ts に渡し、動いているサーバの
// アドレスで呼ばせる
import { API_TOKEN, BUILD_HEADER } from "../../audit/scripts/app.ts";
import { BUILD } from "../../audit/scripts/prepare.ts";
import { signedInHeaders } from "../../audit/scripts/signed-in-headers.ts";

// 置いて、読み直す画像。同じ ID で2回目に置いても、サーバは同じ答えを返す
const IMAGE_PATH = "/api/app/images/00000000-0000-4000-8000-000000000000/thumb";
// WebP の頭だけを付けた、中身のない画像
const IMAGE = "RIFF    WEBP";

interface Answer {
  path: string;
  headers?: Record<string, string>;
  // 何の答えか(path だけでは分からないとき)
  note?: string;
}

export async function answers(url: string): Promise<Answer[]> {
  const signedIn = await signedInHeaders(url);
  const headers = { ...signedIn, "content-type": "image/webp" };
  const stored = await fetch(url + IMAGE_PATH, { method: "PUT", headers, body: IMAGE });
  if (!stored.ok) throw new Error(`The image wasn't stored: ${stored.status}`);
  return [
    { path: "/api/health" },
    { path: "/api/nothing" },
    { path: "/api/app/changes", note: "no build named" },
    { path: "/api/app/changes", headers: { [BUILD_HEADER]: BUILD }, note: "not signed in" },
    { path: "/api/app/changes", headers: signedIn, note: "signed in" },
    { path: IMAGE_PATH, headers: signedIn, note: "an image, signed in" },
    { path: "/api/v1/memos", note: "no token" },
    {
      path: "/api/v1/memos",
      headers: { authorization: `Bearer ${API_TOKEN}` },
      note: "with the token",
    },
  ];
}
