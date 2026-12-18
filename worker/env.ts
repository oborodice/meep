import type { DrizzleD1Database } from "drizzle-orm/d1";

// Hono に渡す型。Bindings は cloudflare.config.ts から作られる Env(.cloudflare/types/index.d.ts)、
// Variables はリクエストごとに index.ts の前処理で用意するもの(c.var.db で使う)
export type AppEnv = {
  Bindings: Env;
  Variables: { db: DrizzleD1Database };
};
