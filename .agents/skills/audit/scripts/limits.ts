// 判断のもとになる Cloudflare のページを、そのつど読み直し、表の行を出す。値は変わるため、書き写したものを元にしない
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText } from "../../working-rules/scripts/failure.ts";
import { whyNotConnected } from "./why-not-connected.ts";

const USAGE = `usage: node <skills>/audit/scripts/limits.ts <folder>
Fetches Cloudflare's pages on Workers, D1 and R2 (limits, prices, errors, getting back), saves them in
<folder>/limits, and prints the rows of their tables.`;

const SITE = "https://developers.cloudflare.com";
// アプリが使うもの(Worker・画面のファイル・D1・R2・ログ)の、上限・無料枠・エラー・元に戻す方法のページ
const PAGES = [
  "workers/platform/limits",
  "workers/static-assets/billing-and-limitations",
  "workers/configuration/cron-triggers",
  "workers/versions-and-deployments/rollbacks",
  "workers/observability/logs/workers-logs",
  "observability/pricing",
  "d1/platform/limits",
  "d1/platform/pricing",
  "d1/observability/debug-d1",
  "d1/reference/time-travel",
  "r2/get-started",
  "r2/platform/limits",
  "r2/pricing",
  "r2/api/error-codes",
];

// 表の行を、リンクの先と注の番号を落として返す
function tableRows(markdown: string): string[] {
  return markdown
    .split("\n")
    .filter((line) => line.startsWith("|") && !/^[|\s:-]+$/.test(line))
    .map((line) =>
      line
        .replace(/<sup>.*?<\/sup>/g, "")
        .replace(/<br>/g, " ")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"),
    );
}

export type Fetch = (url: string) => Promise<Response>;

class NotConnected extends Error {
  constructor(error: unknown) {
    super(`no connection: ${whyNotConnected(error)}`);
  }
}

// 1ページを読んで folder に残し、表の行を出す
async function printPage(page: string, folder: string, fetchPage: Fetch): Promise<void> {
  const notConnected = (error: unknown) => {
    throw new NotConnected(error);
  };
  const response = await fetchPage(`${SITE}/${page}/index.md`).catch(notConnected);
  if (!response.ok) throw new Error(`the host answered ${response.status}`);
  const markdown = await response.text().catch(notConnected);
  const file = join(folder, `${page.replaceAll("/", "-")}.md`);
  writeFileSync(file, markdown);
  const rows = tableRows(markdown);
  console.log(`\n${SITE}/${page}/ (${file})`);
  for (const row of rows) console.log(`  ${row}`);
  if (rows.length === 0) console.log("  no table: read the page");
}

export async function main(
  args: string[],
  fetchPage: Fetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const folder = join(resolve(parsed.positionals[0]), "limits");
  mkdirSync(folder, { recursive: true });
  const failures: unknown[] = [];
  // 1ページ読めなくても、残りは出す
  for (const page of PAGES) {
    try {
      await printPage(page, folder, fetchPage);
    } catch (error) {
      failures.push(error);
      console.error(`Not read: ${SITE}/${page}/ (${failureText(error)})`);
    }
  }
  if (!env.NODE_USE_ENV_PROXY && failures.some((error) => error instanceof NotConnected))
    console.error(
      "Behind a proxy, set NODE_USE_ENV_PROXY=1: without it, Node.js ignores the proxy",
    );
  return failures.length > 0 ? 1 : 0;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
