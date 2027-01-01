// 文書の、外へのリンクを開き、読めないもの・移ったもの・見出しのないものを出す
import { readFileSync } from "node:fs";
import { setGlobalProxyFromEnv } from "node:http";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { whyNotConnected } from "../../audit/scripts/why-not-connected.ts";
import { readDocuments, type Document } from "./documents.ts";

const USAGE = `usage: node <skills>/audit-docs/scripts/external-links.ts [<document>…]
Opens each https link of the documents and lists those that fail, lead elsewhere or name a heading the page lacks.
Without a document, it goes through all of them.`;
// 今の文書のリンクは、どれも1秒以内に開いた(2026-12-24)。混んでいるサイトも待てるよう、その30倍にする
const TIMEOUT_MS = 30_000;

// 同じ行き先は1つにまとめ、書いてある場所を並べる
function linksOf(documents: Document[]): Map<string, string[]> {
  const places = new Map<string, string[]>();
  for (const { path, text } of documents)
    for (const [i, line] of text.split("\n").entries())
      for (const [, link] of line.matchAll(/\]\((https:[^)\s]+)\)/g))
        places.set(link, [...(places.get(link) ?? []), `${path}:${i + 1}`]);
  return places;
}

// 終わりの / と、サイトが足す言語等の ?… は、違う行き先に数えない
const pageOf = (url: string): string => url.replace(/\?.*$/, "").replace(/\/$/, "");

// GitHub は、見出しの id の前に user-content- を付ける
const hasAnchor = (html: string, anchor: string): boolean =>
  [...html.matchAll(/\b(?:id|name)=["']?([^"'\s>]+)/g)].some(
    ([, id]) => id === anchor || id === `user-content-${anchor}`,
  );

// 問題がなければ undefined
async function problemOf(link: string, open: typeof fetch): Promise<string | undefined> {
  const [url, anchor] = link.split("#");
  try {
    const response = await open(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return `answers ${response.status}`;
    if (pageOf(response.url) !== pageOf(url)) return `leads to ${response.url}`;
    if (anchor === undefined || hasAnchor(await response.text(), anchor)) return undefined;
    return `has no #${anchor} in its HTML`;
  } catch (error) {
    return `can't be opened: ${whyNotConnected(error)}`;
  }
}

export async function main(
  args: string[],
  shell: Shell,
  readFile = (path: string) => readFileSync(path, "utf8"),
  open: typeof fetch = fetch,
): Promise<number> {
  const parsed = readArgs({}, () => true, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const links = linksOf(readDocuments(shell, parsed.positionals, readFile));
    let count = 0;
    // 同じサイトへ一度に頼みすぎないように、1つずつ開く
    for (const [link, places] of links) {
      const problem = await problemOf(link, open);
      if (problem === undefined) continue;
      count += 1;
      console.log(`${link} ${problem} (${places.join(", ")})`);
    }
    console.log(`${count} of ${links.size} links to look at.`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // fetch は、頼まないと HTTPS_PROXY を使わない。プロキシを通さないと名前も引けない所で、リンクが違うと言わないため
  setGlobalProxyFromEnv();
  process.exitCode = await main(process.argv.slice(2), realShell);
}
