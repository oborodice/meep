// アプリの設定を、ビルドのときに読み込む(vite.config.ts から使う)
import { existsSync } from "node:fs";
import type { Plugin } from "vite";
import defaults, { type AppConfig } from "../app.config.ts";

// 既定値(app.config.ts)に、自分の設定(local。ファイルがあれば)を重ねる。
// 自分の設定はないこともあるため、まとめずにそのまま Node.js で読み込む(名前を変数で渡すと、まとめる対象にならない)
export async function loadAppConfig(local: URL): Promise<AppConfig> {
  const overrides: Partial<AppConfig> = existsSync(local) ? (await import(local.href)).default : {};
  return { ...defaults, ...overrides };
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

// index.html の %APP_NAME% に、アプリの名前を入れる。HTML として読まれる文字は書き換える
export function appNameInHtml(appName: string): Plugin {
  const escaped = appName.replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]!);
  return {
    name: "app-name-in-html",
    transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", escaped),
  };
}
