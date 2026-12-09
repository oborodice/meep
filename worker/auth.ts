import { and, eq, gt, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { LoginInput } from "#shared/api";
import { DAY_MS } from "#shared/time";
import type { AppEnv } from "./env";
import { devices, loginThrottle } from "./schema";
import { validate } from "./validate";

// 合言葉でログインした端末に端末トークンを渡し、以後のリクエストはそれで確かめる

const TOKEN_COOKIE = "jeep_token";
// この期間使わなかった端末は、ログインし直す。使うたびに延びる
const TOKEN_TTL_MS = 90 * DAY_MS;
// 最後に使った時刻は、前回からこれ以上空いたときだけ書き直す(リクエストのたびにD1へ書かないため)
const TOUCH_INTERVAL_MS = DAY_MS;
// 合言葉の失敗がこの回数続いたら、しばらくログインを受け付けない(総当たり対策)
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
// 端末の一覧で見分けるために残す User-Agent の長さの上限(普通は数百文字)
const USER_AGENT_MAX_LENGTH = 500;

const loginInput = z.object({
  passphrase: z.string().min(1).max(1000),
}) satisfies z.ZodType<LoginInput>;

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// D1 に残す・D1 で探すときの、端末トークンのハッシュ(両方で必ず同じ作り方にする)
async function hashToken(token: string): Promise<string> {
  return toHex(await sha256(token));
}

// 端末トークンを Cookie で渡す。JS から読めず(HttpOnly)、ほかのサイトからのリクエストには付かない(SameSite=Strict)
function setTokenCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, TOKEN_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/api/app",
    maxAge: TOKEN_TTL_MS / 1000,
  });
}

// 総当たり対策。止めているなら、受け付けるまでの残り(ミリ秒)を返す。止めていなければ 0
async function getLockRemaining(db: DrizzleD1Database, now: number): Promise<number> {
  const row = await db
    .select({ lockedUntil: loginThrottle.lockedUntil })
    .from(loginThrottle)
    .where(eq(loginThrottle.id, 1))
    .get();
  if (!row) throw new Error("login_throttle is not initialized");
  return Math.max(0, row.lockedUntil - now);
}

// 失敗を数え、上限に達したら止める(止めたら数え直す)。右辺の failures は書き換える前の値
async function recordFailure(db: DrizzleD1Database, now: number): Promise<void> {
  const reachesLimit = sql`${loginThrottle.failures} + 1 >= ${MAX_LOGIN_FAILURES}`;
  await db
    .update(loginThrottle)
    .set({
      failures: sql`CASE WHEN ${reachesLimit} THEN 0 ELSE ${loginThrottle.failures} + 1 END`,
      lockedUntil: sql`CASE WHEN ${reachesLimit} THEN ${now + LOGIN_LOCK_MS} ELSE ${loginThrottle.lockedUntil} END`,
    })
    .where(eq(loginThrottle.id, 1));
}

// 成功したら数え直す(失敗がなければ書き込まない)
async function resetFailures(db: DrizzleD1Database): Promise<void> {
  await db
    .update(loginThrottle)
    .set({ failures: 0 })
    .where(and(eq(loginThrottle.id, 1), gt(loginThrottle.failures, 0)));
}

const app = new Hono<AppEnv>();

// 合言葉が合えば、端末トークンを作って渡す。D1 にはハッシュだけを残す。
// 失敗が続いたら、しばらくは合言葉を確かめずに 429 を返す
app.post("/login", validate("json", loginInput), async (c) => {
  const { passphrase } = c.req.valid("json");
  if (!c.env.PASSPHRASE) throw new Error("PASSPHRASE is not configured");

  const db = c.var.db;
  const now = Date.now();
  const lockRemaining = await getLockRemaining(db, now);
  if (lockRemaining > 0) {
    c.header("Retry-After", String(Math.ceil(lockRemaining / 1000)));
    return c.json({ error: "Too many failed attempts" }, 429);
  }

  // 比べる時間から合言葉を推測されないよう、ハッシュにして長さを揃え、一定時間で比べる
  const [given, expected] = await Promise.all([sha256(passphrase), sha256(c.env.PASSPHRASE)]);
  if (!crypto.subtle.timingSafeEqual(given, expected)) {
    await recordFailure(db, now);
    return c.json({ error: "Invalid passphrase" }, 401);
  }
  await resetFailures(db);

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

// 端末トークンがない・知らない・期限切れなら 401 を返す(リダイレクトはしない。裏で送っているときに気付けるように)
export const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, TOKEN_COOKIE);
  if (!token) return c.json({ error: "Unauthorized" }, 401);

  const db = c.var.db;
  const now = Date.now();
  const device = await db
    .select({ id: devices.id, lastUsedAt: devices.lastUsedAt })
    .from(devices)
    .where(
      and(
        eq(devices.tokenHash, await hashToken(token)),
        gt(devices.lastUsedAt, now - TOKEN_TTL_MS),
      ),
    )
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
