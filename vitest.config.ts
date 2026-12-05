// テストの設定。vite.config.ts とは分け、アプリのビルド用のプラグイン(Cloudflare・PWA 等)をテストに持ち込まない。
// 動かす環境ごとに「プロジェクト」を分け、npm test 1つで全部を動かす
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// 結合テスト(保存場所・通信につないで確かめる)のファイル名。ユニットテストと分けるため
const INTEGRATION = '**/*.integration.test.ts'

export default defineConfig({
  test: {
    // テストごとに、差し替えた関数(vi.spyOn)とグローバル(vi.stubGlobal)を元に戻す。
    // 手で戻すと、確かめる処理が途中で失敗したときに戻らず、後のテストに残るため
    restoreMocks: true,
    unstubGlobals: true,
    // どのプロジェクトにも extends: true を付け、上の設定を引き継ぐ(付けないと、プロジェクトは上の設定を引き継がない)
    projects: [
      {
        extends: true,
        // ユニットテスト: 保存場所・通信・画面の描画に頼らず、テストの中だけで答えが確かめられるもの。Node.js で動かす
        test: {
          name: 'unit',
          include: ['shared/**/*.test.ts', 'src/**/*.test.ts', 'sw/**/*.test.ts', 'worker/**/*.test.ts'],
          exclude: [INTEGRATION],
        },
      },
      {
        extends: true,
        // サーバーの結合テスト: 手元の workerd の中で Worker を動かし、wrangler.jsonc どおりの D1 を渡す。
        // D1 はテストのファイルごとに分けられ、終わったら消える(本番にも、手元の開発用の D1 にも触らない)
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: './wrangler.jsonc' },
            miniflare: {
              bindings: {
                // .dev.vars の合言葉には頼らない(CI 等、.dev.vars がない所でも動くように)
                PASSPHRASE: 'test-passphrase',
                // テストの前に D1 に当てるマイグレーション(worker/test/apply-migrations.ts で当てる)
                TEST_MIGRATIONS: await readD1Migrations('./migrations'),
              },
            },
          })),
        ],
        test: {
          name: 'worker',
          include: [`worker/${INTEGRATION}`],
          setupFiles: ['./worker/test/apply-migrations.ts'],
        },
      },
    ],
  },
})
