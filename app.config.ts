// アプリの設定の既定値。自分の値にしたい項目は、このファイルではなく app.config.local.ts(git に入れない)に
// 変えたい項目だけを書く。たとえば:
//
//   import type { AppConfig } from "./app.config.ts";
//   export default { name: "My Notes" } satisfies Partial<AppConfig>;
//
// ビルドとデプロイのときに2つを合わせ(app.config.local.ts が勝つ)、画面・manifest・Cloudflare に作るものの名前等に使う
export interface AppConfig {
  // アプリの名前。タブの題・ホーム画面の名前・サインイン画面の見出し・画面の知らせに出る
  name: string;
  // アプリの説明。インストールの画面等に出る(manifest の description)
  description: string;
  // Cloudflare に作るものの名前。Worker と D1 はこの名前、R2 は「この名前-images」になる。
  // 同じアカウントに Meep を2つ置くときは、ぶつからないよう別の名前にする(変えると別の Worker・D1・R2 ができ、前のデータは移らない)
  resourceName: string;
}

export default {
  name: "Meep",
  description: "A simple, card-style notes app",
  resourceName: "meep",
} satisfies AppConfig;
