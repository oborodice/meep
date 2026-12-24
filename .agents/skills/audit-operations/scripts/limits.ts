// 判断のもとになる Cloudflare のページを、そのつど読み直し、表の行を出す。値は変わるため、このリポジトリには書き写さない
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";

const USAGE = `usage: node .claude/skills/audit-operations/scripts/limits.ts <folder>
Fetches Cloudflare's pages on what Meep uses (limits, prices, errors, getting back), saves them in
<folder>/limits, and prints the rows of their tables.`;

const SITE = "https://developers.cloudflare.com";
// Meep が使うもの(Worker・画面のファイル・D1・R2・ログ)の、上限・無料枠・エラー・元に戻す方法のページ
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

export async function main(args: string[], fetchPage: Fetch = fetch): Promise<number> {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const folder = join(resolve(parsed.positionals[0]!), "limits");
  let failed = false;
  mkdirSync(folder, { recursive: true });
  // 1ページ読めなくても、残りは出す
  for (const page of PAGES) {
    try {
      const response = await fetchPage(`${SITE}/${page}/index.md`);
      if (!response.ok) throw new Error(`${response.status}`);
      const markdown = await response.text();
      const file = join(folder, `${page.replaceAll("/", "-")}.md`);
      writeFileSync(file, markdown);
      const rows = tableRows(markdown);
      console.log(`\n${SITE}/${page}/ (${file})`);
      for (const row of rows) console.log(`  ${row}`);
      if (rows.length === 0) console.log("  no table: read the page");
    } catch (error) {
      failed = true;
      console.error(`Not read: ${SITE}/${page}/`);
      printFailure(error);
    }
  }
  return failed ? 1 : 0;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
