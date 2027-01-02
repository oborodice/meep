import { cloudflare } from "@cloudflare/vite-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { loadAppConfig, valuesInHtml } from "./vite/app-config.ts";
import { THEME_BACKGROUNDS } from "./src/lib/theme/backgrounds.ts";
import { worktreesIn } from "./scripts/worktree.ts";
import { buildId } from "./vite/build-id.ts";
import { classicScript } from "./vite/classic-script.ts";
import { licenses } from "./vite/licenses.ts";
import { preloadApp } from "./vite/preload-app.ts";

// アプリの設定。既定値(app.config.ts)に、自分の設定(app.config.local.ts。あれば)を重ねる
const appConfig = await loadAppConfig();

const WORKTREES = `${worktreesIn(import.meta.dirname)}/`;

// https://vite.dev/config/
export default defineConfig({
  // 画面とサーバの版の印(shared/build.ts)。ビルドした時刻から作り、画面・Service Worker・サーバのどれにも同じ値が入る
  // (この設定は1回のビルドで何度も読み込まれるため、作るのは初めの1回だけにする。vite/build-id.ts)
  define: {
    __BUILD_ID__: JSON.stringify(buildId()),
    __APP_NAME__: JSON.stringify(appConfig.name),
  },
  // 対応ブラウザ(Safari 18・Chrome 128・Firefox 125 以上)は、どれも modulepreload を知っているため、補いは要らない
  build: { modulePreload: { polyfill: false } },
  // このフォルダの中に作る、エージェントの worktree は見張らない。見張ると、そこで tsconfig.json や index.html が変わるたびに、
  // ここの開発サーバの画面が読み込み直される。worktree の中で動かしたサーバが、自分のファイルまで外さないように、絶対パスで比べる
  server: { watch: { ignored: (path) => path.startsWith(WORKTREES) } },
  plugins: [
    svelte(),
    tailwindcss(),
    // 端末の上下のバーの色(theme-color)は、端末の設定に合わせたテーマの背景の色にする
    valuesInHtml({
      APP_NAME: appConfig.name,
      LIGHT_BACKGROUND: THEME_BACKGROUNDS.light,
      DARK_BACKGROUND: THEME_BACKGROUNDS.dark,
    }),
    // 描画の前にテーマを当てるスクリプト(index.html の head で読む)
    classicScript("theme.js", "src/lib/theme/apply-before-render.ts"),
    // 入口の後に読み込むアプリも、先に取りに行く行(index.html の head に足す)
    preloadApp(),
    // アプリに入れたパッケージのライセンスの文
    licenses("licenses.txt", import.meta.dirname),
    // Worker の環境の名前を worker にする(既定は ssr)。ssr のままだと、Svelte のプラグインが ssr の設定に足す外部のパッケージ
    // (tinypool)を Worker も受け継ぎ、開発サーバが起動しない
    cloudflare({
      viteEnvironment: { name: "worker" },
      // Worker のデバッガのポートは、空いているものをシステムに選ばせる。既定(9229 から順に、空いているものを探す)では、
      // 2つの worktree で同時に起動すると、同じポートを選び、片方が EADDRINUSE で止まる。
      // デバッガは、起動したときに出る Debug の URL(/__debug)から開く
      // (npm run preview では、シークレットウィンドウで。アプリを開いたことのあるブラウザでは、Service Worker がアプリの画面を返す)
      inspectorPort: 0,
    }),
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
      // manifest のアイコン(下の icons。合わせて約50KB)は、既定ではキャッシュするが、外す。アプリの画面には出ず、
      // ブラウザが、アプリをインストールできるか確かめるときと、インストールするときにしか使わないため。
      // 外したことで、パソコンの Chrome では次のようになる:
      // - タブで開くたびに、確かめるための1つ(pwa-192.png)を、サーバに取りに行く
      // - 通信がないときに開いたタブでは、インストールできるアプリとみなされない
      // - 開いた後に通信が切れたタブからインストールすると、名前の頭文字だけの仮のアイコンになる
      includeManifestIcons: false,
      // キャッシュする対象に、WebP を作るライブラリの WebAssembly(.wasm)も足す(既定は JS・CSS・HTML だけ)。
      // オフラインでも画像を付けられるように。読み込むのは画像を付けるときだけ(開くときには読まない)
      injectManifest: { globPatterns: ["**/*.{js,css,html,wasm}"] },
      manifest: {
        name: appConfig.name,
        short_name: appConfig.name,
        description: appConfig.description,
        lang: "ja",
        // アプリの ID。書かないと start_url が ID になり、start_url を変えると、入れてある端末では別のアプリになる
        // (更新が届かず、入れ直しになる)。今の ID(start_url と同じ "/")のまま固定する
        id: "/",
        start_url: "/",
        display: "standalone",
        // 起動画面(Android。アイコンとアプリ名を、この色の上に出す)の背景と、画面を読み込むまでの上下のバーの色。
        // 明るいテーマの背景(白)にそろえ、開いた画面へ自然につなぐ。
        // manifest には色を1つしか書けず、暗いテーマでは白から切り替わる(初めのテーマは明るいほうのため、そちらに合わせた)
        background_color: THEME_BACKGROUNDS.light,
        theme_color: THEME_BACKGROUNDS.light,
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
