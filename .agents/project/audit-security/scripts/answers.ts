// Meep の API の答えのうち、見出しを並べるもの。スキル audit-security の response-headers.ts に渡し、動いているサーバの
// アドレスで呼ばせる。サーバの秘密の値とビルドの名前は、監査のために動かすときのもの(.agents/project/audit/running-the-app.md)
const SECRET = "local";
const BUILD = { "x-meep-build": "a" };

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

// サインインした端末のヘッダ
async function signIn(url: string): Promise<Record<string, string>> {
  const response = await fetch(`${url}/api/app/auth/sign-in`, {
    method: "POST",
    body: JSON.stringify({ passphrase: SECRET }),
    headers: { ...BUILD, "content-type": "application/json" },
  });
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) {
    const wait = response.headers.get("retry-after");
    // 違うパスフレーズが続くと、しばらく、どのサインインも断る
    const hint = wait
      ? `wait ${wait} seconds: too many wrong passphrases were tried`
      : `the server needs the passphrase "${SECRET}" and the build "${BUILD["x-meep-build"]}"`;
    throw new Error(`Not signed in: ${response.status}; ${hint}`);
  }
  return { ...BUILD, cookie };
}

export async function answers(url: string): Promise<Answer[]> {
  const signedIn = await signIn(url);
  const headers = { ...signedIn, "content-type": "image/webp" };
  const stored = await fetch(url + IMAGE_PATH, { method: "PUT", headers, body: IMAGE });
  if (!stored.ok) throw new Error(`The image wasn't stored: ${stored.status}`);
  return [
    { path: "/api/health" },
    { path: "/api/nothing" },
    { path: "/api/app/changes", note: "no build named" },
    { path: "/api/app/changes", headers: BUILD, note: "not signed in" },
    { path: "/api/app/changes", headers: signedIn, note: "signed in" },
    { path: IMAGE_PATH, headers: signedIn, note: "an image, signed in" },
    { path: "/api/v1/memos", note: "no token" },
    {
      path: "/api/v1/memos",
      headers: { authorization: `Bearer ${SECRET}` },
      note: "with the token",
    },
  ];
}
