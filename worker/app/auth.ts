import { and, eq, gt, lte, not, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { SignInInput } from "#shared/api";
import { DAY_MS } from "#shared/time";
import type { AppEnv } from "../env";
import { devices, signInThrottle } from "../schema";
import { sameSecret, sha256 } from "../secret";
import { validate } from "../validate";

// パスフレーズでサインインした端末に端末トークンを渡し、以後のリクエストはそれで確かめる

const TOKEN_COOKIE = "meep_token";
// この期間使わなかった端末は、サインインし直す。使うたびに延びる
const TOKEN_TTL_MS = 90 * DAY_MS;
// 最後に使った時刻は、前回からこれ以上空いたときだけ書き直す(リクエストのたびにD1へ書かないため)
const TOUCH_INTERVAL_MS = DAY_MS;
// パスフレーズの失敗がこの回数続いたら、しばらくサインインを受け付けない(総当たり対策)
const MAX_SIGN_IN_FAILURES = 5;
const SIGN_IN_LOCK_MS = 15 * 60 * 1000;
// 期限内の端末か(最後に使ってから TOKEN_TTL_MS たっていない)。使える端末を探すときと、期限切れの行を消すときで、境目をそろえる
function isAlive(now: number): SQL {
  return gt(devices.lastUsedAt, now - TOKEN_TTL_MS);
}

// 端末の一覧で見分けるために残す User-Agent の長さの上限(普通は数百文字)
const USER_AGENT_MAX_LENGTH = 500;

const signInInput = z.object({
  passphrase: z.string().min(1).max(1000),
}) satisfies z.ZodType<SignInInput>;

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
  path: "/api/app",
} as const;

// 端末トークンを Cookie で渡す
function setTokenCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, TOKEN_COOKIE, token, { ...TOKEN_COOKIE_OPTIONS, maxAge: TOKEN_TTL_MS / 1000 });
}

// 総当たり対策。パスフレーズを比べる前に、失敗を1回分先に数える(枠を取る)。上限に達したら、その場で止める(止めたら数え直す)。
// 止めているかの確かめと数えるのを1回の書き込みにする(読んでから書くまでに、同時に送られた分がすり抜けないように)。
// 止めているなら、受け付けるまでの残り(ミリ秒)を返す。枠を取れたら、この枠で止めたかを返す
async function takeAttempt(
  db: DrizzleD1Database,
  now: number,
): Promise<{ lockRemaining: number } | { locked: boolean }> {
  // 右辺の failures は書き換える前の値
  const reachesLimit = sql`${signInThrottle.failures} + 1 >= ${MAX_SIGN_IN_FAILURES}`;
  const taken = await db
    .update(signInThrottle)
    .set({
      failures: sql`CASE WHEN ${reachesLimit} THEN 0 ELSE ${signInThrottle.failures} + 1 END`,
      lockedUntil: sql`CASE WHEN ${reachesLimit} THEN ${now + SIGN_IN_LOCK_MS} ELSE ${signInThrottle.lockedUntil} END`,
    })
    .where(and(eq(signInThrottle.id, 1), lte(signInThrottle.lockedUntil, now)))
    .returning({ lockedUntil: signInThrottle.lockedUntil })
    .get();
  if (taken) return { locked: taken.lockedUntil > now };

  const row = await db
    .select({ lockedUntil: signInThrottle.lockedUntil })
    .from(signInThrottle)
    .where(eq(signInThrottle.id, 1))
    .get();
  if (!row) throw new Error("sign_in_throttle is not initialized");
  // 書き込みと読むまでの間に、期限が過ぎていることがある。そのときも 0 にせず、すぐ試し直せる1秒にする
  return { lockRemaining: Math.max(1000, row.lockedUntil - now) };
}

// 成功したら、取った枠を返して数え直す。この枠で止めていたら、止めるのもやめる(合っていた試みは、失敗ではないため)
async function releaseAttempt(db: DrizzleD1Database, locked: boolean): Promise<void> {
  await db
    .update(signInThrottle)
    .set({ failures: 0, ...(locked && { lockedUntil: 0 }) })
    .where(eq(signInThrottle.id, 1));
}

const app = new Hono<AppEnv>();

// パスフレーズが合えば、端末トークンを作って渡す。D1 にはハッシュだけを残す。
// 失敗が続いたら、しばらくはパスフレーズを確かめずに 429 を返す
app.post("/sign-in", validate("json", signInInput), async (c) => {
  const { passphrase } = c.req.valid("json");
  if (!c.env.PASSPHRASE) throw new Error("PASSPHRASE is not configured");

  const db = c.var.db;
  const now = Date.now();
  const attempt = await takeAttempt(db, now);
  if ("lockRemaining" in attempt) {
    c.header("Retry-After", String(Math.ceil(attempt.lockRemaining / 1000)));
    return c.json({ error: "Too many failed attempts" }, 429);
  }

  // 外れたら、取った枠がそのまま失敗の1回になる
  if (!(await sameSecret(passphrase, c.env.PASSPHRASE)))
    return c.json({ error: "Invalid passphrase" }, 401);
  await releaseAttempt(db, attempt.locked);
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

// 端末トークンがない・知らない・期限切れなら 401 を返す(リダイレクトはしない。裏で送っているときに気付けるように)
export const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, TOKEN_COOKIE);
  if (!token) return c.json({ error: "Unauthorized" }, 401);

  const db = c.var.db;
  const now = Date.now();
  const device = await db
    .select({ id: devices.id, lastUsedAt: devices.lastUsedAt })
    .from(devices)
    .where(and(eq(devices.tokenHash, await hashToken(token)), isAlive(now)))
    .get();
  if (!device) return c.json({ error: "Unauthorized" }, 401);

  // 使うたびに期限を延ばす(D1 と Cookie の両方)
  if (now - device.lastUsedAt > TOUCH_INTERVAL_MS) {
    await db.update(devices).set({ lastUsedAt: now }).where(eq(devices.id, device.id));
    setTokenCookie(c, token);
  }
  await next();
};

export default app;
