// ビルドしたアプリを出し、種類ごとのファイルと API の答えの見出しを並べる。見出しが同じものは、まとめて出す。
// 足りないものがないかは決めない(.agents/skills/criteria/stack/security.md の Response headers)
import { readdirSync } from "node:fs";
import { extname } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { API_TOKEN, BUILD_HEADER, startServer } from "../../audit/scripts/app/app.ts";
import { BUILD } from "../../audit/scripts/app/prepare.ts";
import { signedInHeaders } from "../../audit/scripts/app/signed-in-headers.ts";

const USAGE = `usage: node <skills>/audit-security/scripts/response-headers.ts <free port>
Serves the build that prepare.ts made, asks for one file of each type and for answers of the API,
signed in and not, one of them an image that it stores first. Prints the status, the content type and
the other headers of each; equal headers come together.`;

// ビルドの出力のうち、そのまま返すファイル
const SERVED = ".cloudflare/output/v1/workers/default/assets";
// 答えごとに違うか、つなぎ方だけのもの。守りには関わらない
const NOISE = ["connection", "content-length", "date", "etag", "keep-alive", "transfer-encoding"];

// 置いて、読み直す画像。同じ ID で2回目に置いても、サーバは同じ答えを返す
const IMAGE_PATH = "/api/app/images/00000000-0000-4000-8000-000000000000/thumb";
// WebP の頭だけを付けた、中身のない画像
const IMAGE = "RIFF    WEBP";

interface Ask {
  path: string;
  headers?: Record<string, string>;
  // 何の答えか(path だけでは分からないとき)
  note?: string;
}

// signedIn は、サインインした端末のヘッダ
const apiAsks = (signedIn: Record<string, string>): Ask[] => [
  { path: "/api/health" },
  { path: "/api/nothing" },
  { path: "/api/app/changes", note: "no build named" },
  { path: "/api/app/changes", headers: { [BUILD_HEADER]: BUILD }, note: "not signed in" },
  { path: "/api/app/changes", headers: signedIn, note: "signed in" },
  { path: IMAGE_PATH, headers: signedIn, note: "an image, signed in" },
  { path: "/api/v1/memos", note: "no token" },
  {
    path: "/api/v1/memos",
    headers: { authorization: `Bearer ${API_TOKEN}` },
    note: "with the token",
  },
];

// 種類(拡張子)ごとに、ファイルを1つ選ぶ
function fileAsks(served: string): Ask[] {
  const byType = new Map<string, string>();
  for (const path of readdirSync(served, { recursive: true, encoding: "utf8" }).sort()) {
    const type = extname(path);
    // 拡張子がないのは、フォルダと、Cloudflare への設定で返すファイルではない _headers
    if (type !== "" && !byType.has(type)) byType.set(type, path);
  }
  return [...byType.values()].map((path) => ({ path: `/${path}` }));
}

async function storeImage(url: string, signedIn: Record<string, string>): Promise<void> {
  const headers = { ...signedIn, "content-type": "image/webp" };
  const response = await fetch(url + IMAGE_PATH, { method: "PUT", headers, body: IMAGE });
  if (!response.ok) throw new Error(`The image wasn't stored: ${response.status}`);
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
export async function main(
  args: string[],
  start: (port: number) => ReturnType<typeof startServer>,
  served: string,
): Promise<number> {
  const read = readArgs(
    {},
    ({ positionals }) => positionals.length === 1 && /^[1-9]\d*$/.test(positionals[0]),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  try {
    // ないファイルには、index.html で答える
    const pageAsks = [{ path: "/" }, { path: "/nothing" }, ...fileAsks(served)];
    const server = await start(Number(read.positionals[0]));
    try {
      const signedIn = await signedInHeaders(server.url);
      await storeImage(server.url, signedIn);
      await printHeaders(server.url, [...pageAsks, ...apiAsks(signedIn)]);
    } finally {
      await server.stop();
    }
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2), startServer, SERVED);
}
