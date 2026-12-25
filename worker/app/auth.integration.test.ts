import { env, exports } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from "#shared/time";
import { devices, signInAttempts } from "../schema";
import { currentBuild } from "../test/build";
import { postSignIn, signInCookie } from "../test/sign-in";
import { expectInvalid } from "../test/responses";
import { PASSPHRASE_MAX_LENGTH, TOKEN_TTL_MS, USER_AGENT_MAX_LENGTH } from "./auth";

// 端末トークンの Cookie の名前。auth.ts の値は使わない(変えると、どの端末もサインアウトされるため、auth.ts で変わったら気付けるように)
const TOKEN_COOKIE = "meep_token";

// D1 を直接読み書きするとき(アプリと同じく Drizzle で。列の名前と型を schema.ts と合わせて確かめられるように)
const db = drizzle(env.DB);

// パスフレーズでサインインし、応答を返す(受け付ける値を確かめるときは、postSignIn を直接使う)
function signIn(
  passphrase: string = env.PASSPHRASE,
  headers: Record<string, string> = {},
): Promise<Response> {
  return postSignIn({ passphrase }, headers);
}

// サインインして、端末トークン(Cookie の値)を返す
async function signInToken(headers: Record<string, string> = {}): Promise<string> {
  const [name, token] = (await signInCookie(headers)).split("=");
  expect(name).toBe(TOKEN_COOKIE);
  return token;
}

// 今の版の画面から、そのトークンの Cookie を付けて送るヘッダー。token を省くと、Cookie を付けない
function withToken(token?: string): Record<string, string> {
  return token === undefined
    ? currentBuild
    : { ...currentBuild, cookie: `${TOKEN_COOKIE}=${token}` };
}

// サインインが要る API を、そのトークンで呼ぶ
function useToken(token?: string): Promise<Response> {
  return exports.default.fetch("https://meep.test/api/app/memos", {
    headers: withToken(token),
  });
}

// サインアウトする。token を省くと、Cookie を付けない
function signOut(token?: string): Promise<Response> {
  return exports.default.fetch("https://meep.test/api/app/auth/sign-out", {
    method: "POST",
    headers: withToken(token),
  });
}

// D1 に残すのと同じ作り方のハッシュ(SHA-256 の16進数)。
// auth.ts の hashToken は使わない(作り方が誤っていても、テストも同じ誤りで作り、気付けないため)
async function hash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// そのトークンの端末の行
async function deviceRow(token: string) {
  return db
    .select()
    .from(devices)
    .where(eq(devices.tokenHash, await hash(token)))
    .get();
}

// 時間が過ぎた状態は、D1 の時刻の列を直接書き換えて作る(90日や15分は待てないため)。
// 端末を最後に使った時刻を、指定した時刻にする
async function setLastUsedAt(token: string, time: number): Promise<void> {
  await db
    .update(devices)
    .set({ lastUsedAt: time })
    .where(eq(devices.tokenHash, await hash(token)));
}

// 失敗の数はD1に残り、このファイルのテスト同士で共有されるため、テストごとに消す
beforeEach(async () => {
  await db.delete(signInAttempts);
});

describe("サインイン", () => {
  it("パスフレーズが合えば 204 で、端末トークンを Cookie で渡す", async () => {
    const token = await signInToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect((await useToken(token)).status).toBe(200);
  });

  it("パスフレーズが違えば 401", async () => {
    const res = await signIn("wrong");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid passphrase" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("Cookie は JS から読めず、ほかのサイトからは付かず、画面用の API(/api/app)だけに付き、90日で切れる", async () => {
    const cookie = (await signIn()).headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; Secure/);
    expect(cookie).toMatch(/; SameSite=Strict/);
    expect(cookie).toMatch(/; Path=\/api\/app;/);
    expect(cookie).toMatch(`; Max-Age=${TOKEN_TTL_MS / SECOND_MS}`);
  });

  it("サインインすると、90日使っていない端末の行を消す(89日の端末は残す)", async () => {
    const expired = await signInToken();
    const recent = await signInToken();
    await setLastUsedAt(expired, Date.now() - (TOKEN_TTL_MS + SECOND_MS));
    await setLastUsedAt(recent, Date.now() - (TOKEN_TTL_MS - DAY_MS));

    await signInToken();
    expect(await deviceRow(expired)).toBeUndefined();
    expect(await deviceRow(recent)).toBeDefined();
  });

  it("パスフレーズが違えば、期限切れの端末の行も消さない", async () => {
    const expired = await signInToken();
    await setLastUsedAt(expired, Date.now() - (TOKEN_TTL_MS + SECOND_MS));

    expect((await signIn("wrong")).status).toBe(401);
    expect(await deviceRow(expired)).toBeDefined();
  });

  it("D1 には、トークンそのものではなく、ハッシュだけを残す", async () => {
    const token = await signInToken();
    const row = await deviceRow(token);
    expect(row).toBeDefined();
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("パスフレーズは1000文字まで受け付けて照合する(JSON で一番大きくなる文字でも、大きさの上限で断らない)", async () => {
    expect((await signIn("a".repeat(PASSPHRASE_MAX_LENGTH))).status).toBe(401);
    // JSON では1文字が6バイト(\u0001)になる
    expect((await signIn("\u0001".repeat(PASSPHRASE_MAX_LENGTH))).status).toBe(401);
  });

  it.each([
    ["大きさを先に伝えていても", (body: string) => body],
    [
      "大きさを伝えずに少しずつ送っても",
      (body: string) => new Blob([body]).stream().pipeThrough(new TransformStream()),
    ],
  ])(
    "一番大きいパスフレーズより、ずっと大きい送り物は、%s、照合せずに 413(失敗にも数えない)",
    async (_, toBody) => {
      for (let i = 0; i < 5; i++) {
        const res = await exports.default.fetch("https://meep.test/api/app/auth/sign-in", {
          method: "POST",
          headers: { "content-type": "application/json", ...currentBuild },
          body: toBody(JSON.stringify({ passphrase: "a".repeat(8 * 1024) })),
        });
        expect(res.status).toBe(413);
        expect(await res.json()).toEqual({ error: "Payload too large" });
      }
      expect((await signIn()).status).toBe(204);
    },
  );

  it.each([
    ["空", { passphrase: "" }],
    ["1001文字", { passphrase: "a".repeat(PASSPHRASE_MAX_LENGTH + 1) }],
    ["文字でない", { passphrase: 1 }],
    ["ない", {}],
  ])("パスフレーズが%sなら、照合せずに 400(失敗にも数えない)", async (_, body) => {
    for (let i = 0; i < 5; i++) {
      const res = await postSignIn(body);
      await expectInvalid(res);
    }
    expect((await signIn()).status).toBe(204);
  });

  it("User-Agent は、500文字までに切って残す", async () => {
    const token = await signInToken({ "user-agent": "a".repeat(USER_AGENT_MAX_LENGTH + 100) });
    expect((await deviceRow(token))?.userAgent).toBe("a".repeat(USER_AGENT_MAX_LENGTH));
  });
});

describe("サインインが要る API", () => {
  it("Cookie がなければ 401", async () => {
    const res = await useToken();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("知らないトークンなら 401", async () => {
    expect((await useToken("0".repeat(64))).status).toBe(401);
  });

  it("端末ごとに別のトークンになり、どれも使える(サインインしても、ほかの端末を追い出さない)", async () => {
    const first = await signInToken();
    const second = await signInToken();
    expect(second).not.toBe(first);
    expect((await useToken(first)).status).toBe(200);
    expect((await useToken(second)).status).toBe(200);
  });

  it("端末の行を消すと、その端末だけが 401 になる(なくした端末を締め出す手順)", async () => {
    const lost = await signInToken();
    const kept = await signInToken();
    await db.delete(devices).where(eq(devices.tokenHash, await hash(lost)));
    expect((await useToken(lost)).status).toBe(401);
    expect((await useToken(kept)).status).toBe(200);
  });

  it("89日使っていない端末は、まだ使える", async () => {
    const token = await signInToken();
    await setLastUsedAt(token, Date.now() - (TOKEN_TTL_MS - DAY_MS));
    expect((await useToken(token)).status).toBe(200);
  });

  it("90日使っていない端末は 401", async () => {
    const token = await signInToken();
    await setLastUsedAt(token, Date.now() - (TOKEN_TTL_MS + SECOND_MS));
    expect((await useToken(token)).status).toBe(401);
  });

  it("前回から1日以上空いて使うと、期限を延ばす(D1 を書き直し、Cookie も渡し直す)", async () => {
    const token = await signInToken();
    const before = Date.now();
    await setLastUsedAt(token, before - (DAY_MS + MINUTE_MS));

    const res = await useToken(token);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain(`${TOKEN_COOKIE}=${token}`);
    expect((await deviceRow(token))?.lastUsedAt).toBeGreaterThanOrEqual(before);
  });

  it("前回から1日たっていなければ、何も書き直さない(リクエストのたびに D1 へ書かないため)", async () => {
    const token = await signInToken();
    const lastUsedAt = Date.now() - 23 * HOUR_MS;
    await setLastUsedAt(token, lastUsedAt);

    const res = await useToken(token);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await deviceRow(token))?.lastUsedAt).toBe(lastUsedAt);
  });
});

describe("サインアウト", () => {
  it("204 で、この端末の行を消し、以後そのトークンは 401", async () => {
    const token = await signInToken();
    expect((await signOut(token)).status).toBe(204);
    expect(await deviceRow(token)).toBeUndefined();
    expect((await useToken(token)).status).toBe(401);
  });

  it("ほかの端末は、そのまま使える", async () => {
    const leaving = await signInToken();
    const staying = await signInToken();
    await signOut(leaving);
    expect((await useToken(staying)).status).toBe(200);
  });

  it("Cookie を、渡したときと同じ決まりで消す", async () => {
    const cookie = (await signOut(await signInToken())).headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(new RegExp(`^${TOKEN_COOKIE}=;`));
    expect(cookie).toMatch(/; Max-Age=0/);
    expect(cookie).toMatch(/; Path=\/api\/app;/);
    expect(cookie).toMatch(/; HttpOnly/);
    expect(cookie).toMatch(/; Secure/);
    expect(cookie).toMatch(/; SameSite=Strict/);
  });

  it.each([
    ["Cookie がなくても", undefined],
    ["知らないトークンでも", "0".repeat(64)],
  ])("%s 204(もう締め出されているため)", async (_, token) => {
    expect((await signOut(token)).status).toBe(204);
  });
});

describe("ブラウザのキャッシュを消す", () => {
  it("サインアウトした後(Cookie なし)に呼べて、キャッシュだけを消させる(端末の保存や Service Worker は消させない)", async () => {
    const res = await exports.default.fetch("https://meep.test/api/app/auth/clear-cache", {
      method: "POST",
      headers: withToken(),
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("clear-site-data")).toBe('"cache"');
  });
});

// 数え方そのものは sign-in-throttle.integration.test.ts。ここでは、サインインにつないでいることを確かめる
describe("総当たり対策", () => {
  async function fail(times: number, ip: string): Promise<void> {
    for (let i = 0; i < times; i++) {
      expect((await signIn("wrong", { "cf-connecting-ip": ip })).status).toBe(401);
    }
  }

  it("5回続けて失敗すると、パスフレーズが合っていても 429 と Retry-After(残りの秒数)を返す", async () => {
    await fail(5, "203.0.113.1");
    const res = await signIn(env.PASSPHRASE, { "cf-connecting-ip": "203.0.113.1" });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "Too many failed attempts" });
    const retryAfter = Number(res.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(14 * 60);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);
  });

  it("送り元は、Cloudflare が付ける IP アドレスで見分ける(止めるのは、その送り元だけ)", async () => {
    await fail(5, "203.0.113.1");
    expect((await signIn(env.PASSPHRASE, { "cf-connecting-ip": "203.0.113.2" })).status).toBe(204);
  });

  it("サインインできたら、取った枠を返す(5回目に合っていても止めない)", async () => {
    await fail(4, "203.0.113.1");
    expect((await signIn(env.PASSPHRASE, { "cf-connecting-ip": "203.0.113.1" })).status).toBe(204);
    await fail(4, "203.0.113.1");
    expect((await signIn(env.PASSPHRASE, { "cf-connecting-ip": "203.0.113.1" })).status).toBe(204);
  });

  it("止めている間も、サインイン済みの端末はそのまま使える(止めるのはサインインだけ)", async () => {
    const token = await signInToken();
    await fail(5, "203.0.113.1");
    expect((await signIn(env.PASSPHRASE, { "cf-connecting-ip": "203.0.113.1" })).status).toBe(429);
    expect((await useToken(token)).status).toBe(200);
  });
});
