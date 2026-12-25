import { and, eq, gt, not, type SQL } from "drizzle-orm";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { APP_API, type SignInInput } from "#shared/api";
import { DAY_MS, SECOND_MS } from "#shared/time";
import type { AppEnv } from "../env";
import { devices } from "../schema";
import { sameSecret, sha256 } from "../secret";
import { releaseAttempt, takeAttempt } from "../sign-in-throttle";
import { sourceKey } from "../source-key";
import { UNAUTHORIZED_BODY, validate } from "../validate";

// パスフレーズでサインインした端末に端末トークンを渡し、以後のリクエストはそれで確かめる

const TOKEN_COOKIE = "meep_token";
// この期間使わなかった端末は、サインインし直す。使うたびに延びる
export const TOKEN_TTL_MS = 90 * DAY_MS;
// 最後に使った時刻は、前回からこれ以上空いたときだけ書き直す(リクエストのたびにD1へ書かないため)
const TOUCH_INTERVAL_MS = DAY_MS;
// 期限内の端末か(最後に使ってから TOKEN_TTL_MS たっていない)。使える端末を探すときと、期限切れの行を消すときで、境目をそろえる
function isAlive(now: number): SQL {
  return gt(devices.lastUsedAt, now - TOKEN_TTL_MS);
}

// 端末の一覧で見分けるために残す User-Agent の長さの上限(普通は数百文字)
export const USER_AGENT_MAX_LENGTH = 500;

export const PASSPHRASE_MAX_LENGTH = 1000;
const signInInput = z.object({
  passphrase: z.string().min(1).max(PASSPHRASE_MAX_LENGTH),
}) satisfies z.ZodType<SignInInput>;

// サインインの送り物の大きさを、読む前に絞る(サインインは誰でも送れるため、大きなものを読まされないように)。
// 受け付けるパスフレーズで一番大きくなるのは、1文字が JSON で6バイト(\u0001 等)になるときで、それに枠の分を足す
const limitSignInBody = bodyLimit({
  maxSize: PASSPHRASE_MAX_LENGTH * 6 + 1024,
  onError: (c) => c.json({ error: "Payload too large" }, 413),
});

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// D1 に残す・D1 で探すときの、端末トークンのハッシュ(両方で必ず同じ作り方にする)
async function hashToken(token: string): Promise<string> {
  return toHex(await sha256(token));
}

// 端末トークンの Cookie の決まり。JS から読めず(HttpOnly)、ほかのサイトからのリクエストには付かない(SameSite=Strict)。
// 渡すときと消すときで同じにする(Path が違うと、別の Cookie として残るため)
const TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "Strict",
  path: APP_API,
} as const;

function setTokenCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, TOKEN_COOKIE, token, { ...TOKEN_COOKIE_OPTIONS, maxAge: TOKEN_TTL_MS / SECOND_MS });
}

const app = new Hono<AppEnv>();

// パスフレーズが合えば、端末トークンを作って渡す。D1 にはハッシュだけを残す。
// 失敗が続いたら、しばらくはパスフレーズを確かめずに 429 を返す
app.post("/sign-in", limitSignInBody, validate("json", signInInput), async (c) => {
  const { passphrase } = c.req.valid("json");
  if (!c.env.PASSPHRASE) throw new Error("PASSPHRASE is not configured");

  const db = c.var.db;
  const now = Date.now();
  const source = sourceKey(c.req.header("cf-connecting-ip"));
  const attempt = await takeAttempt(db, source, now);
  if ("lockRemaining" in attempt) {
    c.header("Retry-After", String(Math.ceil(attempt.lockRemaining / 1000)));
    return c.json({ error: "Too many failed attempts" }, 429);
  }

  // 外れたら、取った枠がそのまま失敗の1回になる
  if (!(await sameSecret(passphrase, c.env.PASSPHRASE)))
    return c.json({ error: "Invalid passphrase" }, 401);
  await releaseAttempt(db, source, attempt, now);
  // 期限切れの端末の行を、ついでに消す(サインインし直すたびに行が増え、残り続けるため)
  await db.delete(devices).where(not(isAlive(now)));

  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const userAgent = (c.req.header("user-agent") ?? "").slice(0, USER_AGENT_MAX_LENGTH);
  await db.insert(devices).values({
    id: crypto.randomUUID(),
    tokenHash: await hashToken(token),
    userAgent,
    createdAt: now,
    lastUsedAt: now,
  });

  setTokenCookie(c, token);
  return c.body(null, 204);
});

// サインアウトする。この端末の行を消し(盗まれたトークンも使えなくなる)、Cookie も消す。
// Cookie がない・知らないトークンでも 204(もう締め出されているため、画面はそのままサインアウトを進めてよい)
app.post("/sign-out", async (c) => {
  const token = getCookie(c, TOKEN_COOKIE);
  if (token) await c.var.db.delete(devices).where(eq(devices.tokenHash, await hashToken(token)));
  deleteCookie(c, TOKEN_COOKIE, TOKEN_COOKIE_OPTIONS);
  return c.body(null, 204);
});

// ブラウザに、このサイトのキャッシュを消させる。今の応答はどれも覚えさせないが(../index.ts)、覚えさせていた前の版の応答が残っているため。
// サインアウトの応答には付けない。ブラウザは、キャッシュ全体(ほかのサイトの分も)を見終えるまで応答を画面に渡さず、
// 端末のメモを消すのが、それだけ遅れるため
app.post("/clear-cache", (c) => {
  c.header("Clear-Site-Data", '"cache"');
  return c.body(null, 204);
});

// 端末トークンがない・知らない・期限切れなら 401 を返す(リダイレクトはしない。裏で送っているときに気付けるように)
export const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, TOKEN_COOKIE);
  if (!token) return c.json(UNAUTHORIZED_BODY, 401);

  const db = c.var.db;
  const now = Date.now();
  const device = await db
    .select({ id: devices.id, lastUsedAt: devices.lastUsedAt })
    .from(devices)
    .where(and(eq(devices.tokenHash, await hashToken(token)), isAlive(now)))
    .get();
  if (!device) return c.json(UNAUTHORIZED_BODY, 401);

  // 使うたびに期限を延ばす(D1 と Cookie の両方)
  if (now - device.lastUsedAt > TOUCH_INTERVAL_MS) {
    await db.update(devices).set({ lastUsedAt: now }).where(eq(devices.id, device.id));
    setTokenCookie(c, token);
  }
  c.set("deviceId", device.id);
  await next();
};

export default app;
