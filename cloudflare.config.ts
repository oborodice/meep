import { bindings, defineConfig, triggers } from "cf/config";
import { loadAppConfig } from "./vite/app-config.ts";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

// 手元の D1 の ID(作った値。本物の D1 の ID ではない)。cf の D1 のコマンドは、名前を受け付けず ID しか受け付けないため、
// 手元では決まった ID を使い、マイグレーション(npm run db:migrate)と開発サーバが同じ手元の D1 を使うようにする。
// package.json の db:migrate と docs/CONTRIBUTING.md にも同じ ID を書いている(変えるときは全部を変える)
const LOCAL_D1_ID = "00000000-0000-4000-8000-000000000001";

const { resourceName } = await loadAppConfig();

// mode は、開発サーバでは development、ビルドでは production(プレビューは preview。npm run preview)、テストでは test、
// cf のコマンドでは undefined
export default defineConfig(({ mode }) => ({
  worker: {
    name: resourceName,
    compatibilityDate: "2026-12-04",
    entrypoint,
    observability: { enabled: true },
    // /api/* は Worker が処理し、それ以外の URL には画面(index.html)を返す
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
    // 毎日 19:00 UTC(日本時間の朝4時。使っていない時間)に、ゴミ箱の期限切れと、しばらくどのメモにも付いていない画像を消す
    // (worker/index.ts の scheduled)
    triggers: [triggers.scheduled({ schedule: "0 19 * * *" })],
    env: {
      // 秘密の値(どちらも必須)。本番は .dev.vars.production、手元は .dev.vars に置く(.dev.vars.example)
      PASSPHRASE: bindings.secret(),
      API_TOKEN: bindings.secret(),
      // 本番のビルドには ID を書かない。デプロイのときに、この名前の D1 を自分のアカウントで探し、なければ作る
      DB: bindings.d1({
        name: resourceName,
        ...(mode === "production" ? {} : { id: LOCAL_D1_ID }),
      }),
      // 画像の置き場所(縮めた画像とサムネイル。worker/app/images.ts)
      IMAGES: bindings.r2({ name: `${resourceName}-images` }),
    },
  },
}));
