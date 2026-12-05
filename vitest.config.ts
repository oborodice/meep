// テストの設定。vite.config.ts とは分け、アプリのビルド用のプラグイン(Cloudflare・PWA 等)をテストに持ち込まない。
// 動かす環境ごとに「プロジェクト」を分け、npm test 1つで全部を動かす
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        // ユニットテスト: 1つの関数の答えを確かめる。Node.js で動かす
        test: {
          name: 'unit',
          include: ['shared/**/*.test.ts', 'src/**/*.test.ts', 'sw/**/*.test.ts', 'worker/**/*.test.ts'],
        },
      },
    ],
  },
})
