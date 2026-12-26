// アプリの設定を、ビルドとデプロイのときに読み込む(vite.config.ts・cloudflare.config.ts から使う)
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import defaults, { type AppConfig } from "../app.config.ts";

// 既定値(app.config.ts)に、自分の設定(local。ファイルがあれば)を重ねる。local はテストで替える。
// 自分の設定はないこともあるため、まとめずにそのまま Node.js で読み込む(名前を変数で渡すと、まとめる対象にならない)。
// cloudflare.config.ts は Worker の型で確かめられ、URL の型が Node.js のものと違うため、文字にして渡す
export async function loadAppConfig(
  local = new URL("../app.config.local.ts", import.meta.url),
): Promise<AppConfig> {
  const overrides: Partial<AppConfig> = existsSync(fileURLToPath(local.href))
    ? (await import(local.href)).default
    : {};
  return { ...defaults, ...overrides };
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

// index.html の %名前% に、その値を入れる(%APP_NAME% にアプリの名前、等)。HTML として読まれる文字は書き換える。
// 設定やビルドで決まる値を、index.html にじかに書かずに済むように(書くと、変えたときに片方だけ残る)
export function valuesInHtml(values: Readonly<Record<string, string>>): Plugin {
  const escape = (value: string) => value.replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]!);
  return {
    name: "values-in-html",
    transformIndexHtml: (html) =>
      Object.entries(values).reduce(
        // 値は関数で渡す。文字列で渡すと、中の $$ や $& が置き換えの記号として読まれる
        (result, [key, value]) => result.replaceAll(`%${key}%`, () => escape(value)),
        html,
      ),
  };
}
