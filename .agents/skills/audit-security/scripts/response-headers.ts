// 動いているサーバの、種類ごとのファイルと、渡された答えの見出しを並べる。見出しが同じものは、まとめて出す。
// 足りないものがないかは決めない(スキル criteria の security の Response headers)
import { readdirSync } from "node:fs";
import { extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { SETTINGS_FILE } from "../../working-rules/scripts/read-settings.ts";
import { readSettings } from "../../working-rules/scripts/settings.ts";

const USAGE = `usage: node <skills>/audit-security/scripts/response-headers.ts <url> [<answers.ts>]
Asks the built app that runs at <url>, such as http://localhost:4600, for its page, for a path that it doesn't
have, and for one file of each type in the folder that servedFiles in ${SETTINGS_FILE} names.
Prints the status, the content type and the other headers of each; equal headers come together.
<answers.ts> names what else to ask for, such as the API: it exports a function answers(url), which may sign in
first, and which returns or promises a list of { path, headers?, note? }.`;

// 答えごとに違うか、つなぎ方だけのもの。守りには関わらない
const NOISE = ["connection", "content-length", "date", "etag", "keep-alive", "transfer-encoding"];

interface Ask {
  path: string;
  headers?: Record<string, string>;
  // 何の答えか(path だけでは分からないとき)
  note?: string;
}

// 種類(拡張子)ごとに、ファイルを1つ選ぶ
function fileAsks(served: string): Ask[] {
  const byType = new Map<string, string>();
  for (const path of readdirSync(served, { recursive: true, encoding: "utf8" }).sort()) {
    const type = extname(path);
    // 拡張子がないのは、フォルダと、置き場所への設定で返すファイルではないもの(_headers)
    if (type !== "" && !byType.has(type)) byType.set(type, path);
  }
  return [...byType.values()].map((path) => ({ path: `/${path}` }));
}

async function projectAsks(url: string, file: string): Promise<Ask[]> {
  const module: { answers?: unknown } = await import(pathToFileURL(resolve(file)).href);
  if (typeof module.answers !== "function") throw new Error(`${file} exports no function answers`);
  return module.answers(url);
}

async function printHeaders(url: string, asks: Ask[]): Promise<void> {
  // 見出しの並び → その見出しで答えた行
  const groups = new Map<string, string[]>();
  for (const { path, headers, note } of asks) {
    const response = await fetch(url + path, { headers, redirect: "manual" });
    await response.body?.cancel();
    const type = response.headers.get("content-type") ?? "no content type";
    const shown = [...response.headers]
      .filter(([name]) => name !== "content-type" && !NOISE.includes(name))
      .map(([name, value]) => `  ${name}: ${value}`);
    const key = shown.join("\n") || "  no other headers";
    const line = `${path}${note ? ` (${note})` : ""}: ${response.status}, ${type}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  for (const [headers, lines] of groups) console.log(`${lines.join("\n")}\n${headers}\n`);
}

// 終わりの番号を返す
export async function main(args: string[], settings = readSettings): Promise<number> {
  const read = readArgs(
    {},
    ({ positionals: [url = "", , ...more] }) => more.length === 0 && /^https?:\/\/./.test(url),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const [given, file] = read.positionals;
  const url = given.replace(/\/$/, "");
  try {
    const { servedFiles } = settings();
    // ないファイルには、画面で答えるアプリがある
    const asks: Ask[] = [{ path: "/" }, { path: "/nothing" }];
    if (servedFiles) asks.push(...fileAsks(servedFiles));
    else console.log(`Left out: the files, since ${SETTINGS_FILE} names no servedFiles\n`);
    if (file !== undefined) asks.push(...(await projectAsks(url, file)));
    await printHeaders(url, asks);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
