// 文書やスクリプトの文に書かれたコマンドを拾い、動かすものがあるかを見る
import { existsSync } from "node:fs";
import packageJson from "../../package.json" with { type: "json" };

// スキルの文とスクリプトは、スキルを入れたフォルダを <skills> と書く(working-rules の「Running the skills' scripts」)。ここでは、それのある所
const skillsHere = (path: string) => path.replace(/^<skills>\//, ".agents/skills/");

// node に続く、スクリプトの道のり。コマンドはリポジトリの一番上で動かすため、道のりもそこから
export const scriptsIn = (text: string): string[] =>
  [...text.matchAll(/\bnode ([^\s"'`]+\.ts)\b/g)].map(([, path]) => skillsHere(path ?? ""));

// npm run に続く名前。後ろの「:」は、文の区切りとみて外す
export const npmScriptsIn = (text: string): string[] =>
  [...text.matchAll(/\bnpm run ([\w:-]*\w)/g)].map(([, name]) => name ?? "");

// 動かすもの(スクリプト、package.json の名前)のないコマンド
export const missingIn = (text: string): string[] => [
  ...scriptsIn(text).filter((path) => !existsSync(path)),
  ...npmScriptsIn(text).filter((name) => !(name in packageJson.scripts)),
];
