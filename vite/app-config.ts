// アプリの設定を、ビルドとデプロイのときに読み込む(vite.config.ts・cloudflare.config.ts・scripts/deploy.ts から使う)
import { lstatSync, readdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import defaults, { type AppConfig } from "../app.config.ts";

// 自分の設定のファイルを読み込み、書き間違いがあれば、そのファイルの名前を挙げて止める。黙って既定値に戻すと、
// 2つ目の Meep のクローンが、既定の名前の、別の Meep の上にデプロイしてしまう
async function readOverrides(local: URL): Promise<Partial<AppConfig>> {
  const file = basename(fileURLToPath(local.href));
  let overrides: unknown;
  try {
    ({ default: overrides } = await import(local.href));
  } catch (error) {
    // 文法の誤りなら、Node.js の言葉には、どのファイルかが入らない
    throw new Error(`${file} can't be loaded: ${String(error)}`, { cause: error });
  }
  if (typeof overrides !== "object" || overrides === null || Array.isArray(overrides)) {
    throw new Error(`${file} must have "export default { … }" with your settings`);
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(defaults, key)) {
      const known = Object.keys(defaults).join(", ");
      throw new Error(`${file} has an unknown setting "${key}". The settings are: ${known}`);
    }
    if (typeof value !== "string") throw new Error(`"${key}" in ${file} must be a string`);
  }
  return overrides;
}

// 自分の設定のファイルがないとき、名前を書き間違えたもの(app.config.locals.ts 等)があれば、止める
function refuseMisnamed(local: string): void {
  const misnamed = readdirSync(dirname(local)).find(
    (name) => name !== "app.config.ts" && /^app\.config\./i.test(name),
  );
  if (misnamed === undefined) return;
  throw new Error(
    `${misnamed} isn't read: your settings go in ${basename(local)}. Rename it, or move it out of this folder`,
  );
}

// 既定値(app.config.ts)に、自分の設定(local。ファイルがあれば)を重ねる。local はテストで替える。
// 自分の設定はないこともあるため、まとめずにそのまま Node.js で読み込む(名前を変数で渡すと、まとめる対象にならない)。
// cloudflare.config.ts は Worker の型で確かめられ、URL の型が Node.js のものと違うため、文字にして渡す
export async function loadAppConfig(
  local = new URL("../app.config.local.ts", import.meta.url),
): Promise<AppConfig> {
  const path = fileURLToPath(local.href);
  // 先のないリンクも、読み込もうとして止める
  if (lstatSync(path, { throwIfNoEntry: false }))
    return { ...defaults, ...(await readOverrides(local)) };
  refuseMisnamed(path);
  return defaults;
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
  // 表(HTML_ESCAPES)にある文字だけを探す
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
