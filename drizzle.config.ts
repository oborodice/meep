import { defineConfig } from "drizzle-kit";

// テーブルの定義(worker/schema.ts)から、マイグレーションの SQL を作る(npm run db:generate)。
// 作った SQL は wrangler が D1 に適用する(npm run db:migrate)。migrations/meta/ は drizzle-kit が前回の定義を覚えておく場所
export default defineConfig({
  dialect: "sqlite",
  schema: "./worker/schema.ts",
  out: "./migrations",
});
