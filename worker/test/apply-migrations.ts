// サーバーの結合テストの前に、テスト用の D1 にテーブルを作る(migrations/ を当てる)
import { type D1Migration, applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// マイグレーションは、テストのときだけ vitest.config.ts から渡す(本番の Env には入れない)
const { DB, TEST_MIGRATIONS } = env as Env & { TEST_MIGRATIONS: D1Migration[] };
await applyD1Migrations(DB, TEST_MIGRATIONS);
