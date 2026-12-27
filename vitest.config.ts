// テストの設定。vite.config.ts とは分け、アプリのビルド用のプラグイン(Cloudflare・PWA 等)はテストに持ち込まず、
// 要るプロジェクトにだけ、要るもの(Svelte・Tailwind)を入れる。
// 動かす環境ごとに「プロジェクト」を分け、npm test 1つで全部を動かす
import { readFileSync } from "node:fs";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { checkNodeVersion } from "./vite/node-version.ts";

// 設定を読む所で確かめるため、テストは1つも動かずに止まる
checkNodeVersion(
  readFileSync(new URL("mise.toml", import.meta.url), "utf8"),
  process.versions.node,
);

// 結合テスト(保存場所・通信につないで確かめる)のファイル名。ユニットテストと分けるため
const INTEGRATION = "**/*.integration.test.ts";
// $state 等を使うファイル(*.svelte.ts)のユニットテストのファイル名。Svelte の変換が要るため、ほかのユニットテストと分ける
const SVELTE_UNIT = "**/*.svelte.test.ts";
// 本物のブラウザで動かすテスト(部品・画面を測る処理・スクリプトのうち画面で動く関数)のファイル名
const IN_BROWSER = "**/*.browser.test.ts";

// *.svelte.ts($state・$effect を使うファイル)を動かすプロジェクトの設定。Node.js で動かすが、ブラウザ向けとして扱う。
// ブラウザ向けにするには2つとも要る(どちらかが欠けると、$effect が動かない):
// - environment(BROWSER_BUILD): *.svelte.ts をブラウザ向けに変換させる(src/test/browser-build.ts)
// - resolve.conditions: Svelte 自体も、ブラウザ向けのものを読み込む
const svelteInBrowser = {
  plugins: [svelte()],
  resolve: { conditions: ["browser"] },
};
const BROWSER_BUILD = "./src/test/browser-build.ts";

export default defineConfig({
  // 画面とサーバの版の印(shared/build.ts)。テストでは決まった値にする。
  // アプリの名前(src/lib/app-name.ts)も決まった値にし、テストが app.config.ts・app.config.local.ts に左右されないようにする
  define: { __BUILD_ID__: JSON.stringify("test-build"), __APP_NAME__: JSON.stringify("Test App") },
  test: {
    // テストごとに、差し替えた関数(vi.spyOn)とグローバル(vi.stubGlobal)を元に戻す。
    // 手で戻すと、確かめる処理が途中で失敗したときに戻らず、後のテストに残るため。
    // 関数(vi.fn)が呼ばれた記録も、テストごとに消える(テストで確かめた)。差し替えた中身(mockImplementation)は残るため、
    // 変えたテストで戻す(mockReset)
    restoreMocks: true,
    unstubGlobals: true,
    // どのプロジェクトにも extends: true を付け、上の設定を引き継ぐ(付けないと、プロジェクトは上の設定を引き継がない)
    projects: [
      {
        extends: true,
        // ユニットテスト: 保存場所・通信・画面の描画に頼らず、テストの中だけで答えが確かめられるもの。Node.js で動かす
        test: {
          name: "unit",
          include: [
            // 直下のファイル(index.html 等)のテスト
            "*.test.ts",
            "shared/**/*.test.ts",
            "src/**/*.test.ts",
            "sw/**/*.test.ts",
            "worker/**/*.test.ts",
            "vite/**/*.test.ts",
            "scripts/**/*.test.ts",
            ".agents/**/*.test.ts",
          ],
          exclude: [INTEGRATION, SVELTE_UNIT, IN_BROWSER],
        },
      },
      {
        extends: true,
        // 本物のブラウザで動かすテスト: 部品を描いて操作する・画面を測る。Playwright で、画面を出さない Chromium を動かす
        // (ブラウザ本体は、npm ci では入らない。入れ方は docs/CONTRIBUTING.md)
        // アプリと同じ CSS(Tailwind・daisyUI)を当てる。当てないと、行の高さ等が本物と違い、測った値が合わない
        plugins: [svelte(), tailwindcss()],
        test: {
          name: "browser",
          include: [`src/${IN_BROWSER}`],
          // 準備のファイルの afterEach(選択が落ちたかの確かめ)を、テストのファイルの afterEach(描いた物を消す)より先に動かす。
          // 後に動かすと、消したことで落ちた分まで数えるため
          sequence: { hooks: "list" },
          setupFiles: ["./src/test/browser-setup.ts"],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: "chromium" }],
          },
        },
      },
      {
        extends: true,
        // *.svelte.ts のユニットテスト: 保存場所・通信に頼らず確かめる。保存場所は使わないため、IndexedDB は置かない
        ...svelteInBrowser,
        test: {
          name: "unit-svelte",
          environment: BROWSER_BUILD,
          include: [`src/${SVELTE_UNIT}`],
        },
      },
      {
        extends: true,
        // 端末の結合テスト: 端末の保存(IndexedDB)につないで確かめる。Node.js で動かし、IndexedDB は fake-indexeddb で置く。
        // 画面のメモの状態等(*.svelte.ts)も動かすため、ブラウザ向けとして扱う
        ...svelteInBrowser,
        test: {
          name: "device",
          environment: BROWSER_BUILD,
          include: [`shared/${INTEGRATION}`, `src/${INTEGRATION}`],
          setupFiles: ["./src/test/indexeddb.ts"],
          // 1件の時間切れを、既定の5秒から30秒に延ばす。テストの中で読み込み直す(vi.resetModules の後に import)ファイルは、
          // 最初のテストで Svelte の変換を待つ。PC が忙しいと5秒を超えて落ち、打ち切られたテストが裏で動き続けて次のテストも巻き添えにした。
          // CPU を使い切る状態で測ると、最初のテストが一番遅くて15.5秒(ほかは3.1秒以内)だったため、その約2倍にする(2026-12-08)
          testTimeout: 30_000,
        },
      },
      {
        extends: true,
        // サーバの結合テスト: 手元の workerd の中で Worker を動かし、cloudflare.config.ts どおりの D1 を渡す。
        // D1 はテストのファイルごとに分けられ、終わったら消える(本番にも、手元の開発用の D1 にも触らない)
        plugins: [
          cloudflareTest(async () => ({
            config: true,
            miniflare: {
              bindings: {
                // .dev.vars のパスフレーズには頼らない(CI 等、.dev.vars がない所でも動くように)
                PASSPHRASE: "test-passphrase",
                API_TOKEN: "test-api-token",
                // テストの前に D1 に当てるマイグレーション(worker/test/apply-migrations.ts で当てる)
                TEST_MIGRATIONS: await readD1Migrations("./migrations"),
              },
              // マイグレーションを、行を入れながら当てるための、空の D1(worker/migrations.integration.test.ts)
              d1Databases: { EMPTY_DB: "empty" },
            },
          })),
        ],
        test: {
          name: "worker",
          // Worker のタイマー(setTimeout 等)の中で投げたエラーは、ほかのプロジェクトと違い、テストを失敗にしない(workerd が
          // 記録に出すだけ)。今の worker/ はタイマーを使わない。使うなら、中の失敗もテストで確かめる
          include: [`worker/${INTEGRATION}`],
          setupFiles: ["./worker/test/apply-migrations.ts"],
        },
      },
      {
        extends: true,
        // スキルのスクリプトのうち、画面で動く関数のテスト: Node.js で動かし、テストのファイルごとに、自分で Chromium を起動する
        test: {
          name: "scripts-browser",
          include: [`.agents/${IN_BROWSER}`],
          // 念のため、ほかのプロジェクト(0)と同時に動かさない(Chromium が増えて、動きの時間を見る browser のテストを遅らせないように)。
          // ふつうは後に動くが、同時に動かす数が1つの PC(CPU が2つ以下)では、Vitest が 0 の方を最後に回すため、先に動く
          sequence: { groupOrder: 1 },
          // Chromium の起動や操作は、CI や忙しい PC では遅くなるため、一番遅かったテスト(1.3秒。2026-12-24)の10倍余りに延ばす
          testTimeout: 15_000,
          hookTimeout: 15_000,
        },
      },
    ],
  },
});
