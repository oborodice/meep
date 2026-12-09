import { cloudflare } from "@cloudflare/vite-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// アプリの色。index.html の theme-color と、アイコン(public/icon.svg・public/maskable.svg)も同じ色にする
const THEME_COLOR = "#3f4a2a";

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    svelte(),
    tailwindcss(),
    cloudflare(),
    // 画面(client)のビルドにだけ使う。Worker のビルドにまで manifest 等が出力されないように
    ...VitePWA({
      // Service Worker は自分で書き(sw/sw.ts)、キャッシュするファイルの一覧の差し込みと manifest の生成だけを任せる
      strategies: "injectManifest",
      srcDir: "sw",
      filename: "sw.ts",
      // キャッシュする対象に、タブのアイコンを足す(既定は JS・CSS・HTML と manifest のアイコンだけ)。
      // maskable.svg は PNG を作るための元の絵なので入れない
      includeAssets: ["icon.svg"],
      // キャッシュする対象に、WebP を作るライブラリの WebAssembly(.wasm)も足す(既定は JS・CSS・HTML だけ)。
      // オフラインでも画像を付けられるように。読み込むのは画像を付けるときだけ(開くときには読まない)
      injectManifest: { globPatterns: ["**/*.{js,css,html,wasm}"] },
      manifest: {
        name: "jeep",
        short_name: "jeep",
        description: "A simple, card-style notes app",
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
