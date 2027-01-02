// 2か所に同じ文がある所を出す
import { readFileSync } from "node:fs";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { linesOutsideBlocks, readDocuments, type Document } from "./documents.ts";

const USAGE = `usage: node <skills>/audit-docs/scripts/repeated-text.ts [<document>…]
Lists the runs of words that stand in two places of the documents, code blocks aside.
Without a document, it goes through all of them.`;
// これより短い一致は出さない。今の文書で測ると、10語で15件、8語では37件になり、増えた分はたまたま同じ言い回しだった(2026-12-24)
export const MIN_WORDS = 10;

interface Word {
  text: string;
  line: number;
}

// 記号・大文字と小文字・リンクの行き先の違いは、違いに数えない
const wordsOf = (markdown: string): Word[] =>
  linesOutsideBlocks(markdown).flatMap((content, i) =>
    (
      content
        .replaceAll(/\]\([^)]*\)/g, "]")
        .toLowerCase()
        .match(/[\p{L}\p{N}_$'’-]+/gu) ?? []
    ).map((text) => ({ text, line: i + 1 })),
  );

function repeats(documents: Document[]): string[] {
  const texts = documents.map(({ path, text }) => ({ path, words: wordsOf(text) }));
  const firstPlaces = new Map<string, { path: string; words: Word[]; at: number }>();
  return texts.flatMap(({ path, words }) => {
    const found: string[] = [];
    let at = 0;
    while (at + MIN_WORDS <= words.length) {
      const joined = (length: number) =>
        words
          .slice(at, at + length)
          .map(({ text }) => text)
          .join(" ");
      const first = firstPlaces.get(joined(MIN_WORDS));
      if (first === undefined) {
        firstPlaces.set(joined(MIN_WORDS), { path, words, at });
        at += 1;
        continue;
      }
      let length = MIN_WORDS;
      while (
        at + length < words.length &&
        first.words[first.at + length]?.text === words[at + length].text
      )
        length += 1;
      const [there, here] = [first.words[first.at].line, words[at].line];
      found.push(`${first.path}:${there} = ${path}:${here}: ${joined(length)}`);
      at += length;
    }
    return found;
  });
}

export function main(
  args: string[],
  shell: Shell,
  readFile = (path: string) => readFileSync(path, "utf8"),
): number {
  const parsed = readArgs({}, () => true, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const found = repeats(readDocuments(shell, parsed.positionals, readFile));
    for (const repeat of found) console.log(repeat);
    console.log(`${found.length} runs of ${MIN_WORDS} or more words stand in two places.`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
