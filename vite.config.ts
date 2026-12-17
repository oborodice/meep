import { cloudflare } from "@cloudflare/vite-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { loadAppConfig, valuesInHtml } from "./vite/app-config.ts";
import { buildId } from "./vite/build-id.ts";
import { classicScript } from "./vite/classic-script.ts";

// アプリの設定。既定値(app.config.ts)に、自分の設定(app.config.local.ts。あれば)を重ねる
const appConfig = await loadAppConfig(new URL("./app.config.local.ts", import.meta.url));

// アプリの色。manifest と index.html の theme-color(%THEME_COLOR% に入れる)に使う。
// アイコン(public/icon.svg・public/maskable.svg)の光の色と、画面の主の色(src/app.css の --color-primary)は、
// ビルドで入れる仕組みがないため、手で同じにする
const THEME_COLOR = "#2563eb";

// https://vite.dev/config/
export default defineConfig({
  // 画面とサーバの版の印(shared/build.ts)。ビルドした時刻から作り、画面・Service Worker・サーバのどれにも同じ値が入る
  // (この設定は1回のビルドで何度も読み込まれるため、作るのは初めの1回だけにする。vite/build-id.ts)
  // アプリの名前(shared/app.ts)も、同じく画面・Service Worker・サーバに入る
  define: {
    __BUILD_ID__: JSON.stringify(buildId()),
    __APP_NAME__: JSON.stringify(appConfig.name),
  },
  plugins: [
    svelte(),
    tailwindcss(),
    valuesInHtml({ APP_NAME: appConfig.name, THEME_COLOR }),
    // 描画の前にテーマを当てるスクリプト(index.html の head で読む)
    classicScript("theme.js", "src/lib/theme/apply-before-render.ts"),
    cloudflare(),
    // 画面(client)のビルドにだけ使う。Worker のビルドにまで manifest 等が出力されないように
    ...VitePWA({
      // Service Worker は自分で書き(sw/sw.ts)、キャッシュするファイルの一覧の差し込みと manifest の生成だけを任せる
      strategies: "injectManifest",
      srcDir: "sw",
      filename: "sw.ts",
      // キャッシュする対象に、タブのアイコンを足す(既定は JS・CSS・HTML と manifest のアイコンだけ)。
      // サインイン画面も、名前の上にこの絵を出すため、通信がないときに開いても絵が欠けないように。
      // maskable.svg は PNG を作るための元の絵なので入れない
      includeAssets: ["icon.svg"],
      // キャッシュする対象に、WebP を作るライブラリの WebAssembly(.wasm)も足す(既定は JS・CSS・HTML だけ)。
      // オフラインでも画像を付けられるように。読み込むのは画像を付けるときだけ(開くときには読まない)
      injectManifest: { globPatterns: ["**/*.{js,css,html,wasm}"] },
      manifest: {
        name: appConfig.name,
        short_name: appConfig.name,
        description: appConfig.description,
        lang: "ja",
        start_url: "/",
        display: "standalone",
        background_color: THEME_COLOR,
        theme_color: THEME_COLOR,
        icons: [
          { src: "/pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }).map((plugin): Plugin => ({
      ...plugin,
      applyToEnvironment: (env) => env.name === "client",
    })),
  ],
});
