import type { DrizzleD1Database } from "drizzle-orm/d1";

// Hono に渡す型。Bindings は cloudflare.config.ts から作られる Env(.cloudflare/types/index.d.ts)、
// Variables はリクエストごとに用意するもの。db は index.ts の前処理で、deviceId(サインインした端末。devices.id)は
// 画面用の API だけで、app/auth.ts の requireDevice が入れる
export type AppEnv = {
  Bindings: Env;
  Variables: { db: DrizzleD1Database; deviceId: string };
};
