// アプリの設定の既定値。自分の値にしたい項目は、このファイルではなく app.config.local.ts(git に入れない)に
// 変えたい項目だけを書く。たとえば:
//
//   import type { AppConfig } from "./app.config.ts";
//   export default { appName: "My Notes" } satisfies Partial<AppConfig>;
//
// ビルドのときに vite.config.ts が2つを合わせ(app.config.local.ts が勝つ)、画面と Service Worker に埋め込む
export interface AppConfig {
  // アプリの名前。タブの題・ホーム画面の名前・ログイン画面の見出し・画面の知らせに出る
  appName: string;
}

export default { appName: "Meep" } satisfies AppConfig;
