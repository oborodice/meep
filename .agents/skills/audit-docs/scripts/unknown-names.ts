// 文書が挙げる名前(ファイル・コマンド・関数・設定・画面の言葉)のうち、文書の外のどこにもないものを出す
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { isTest } from "../../working-rules/scripts/files.ts";
import { linesOutsideBlocks, readDocuments, type Document } from "./documents.ts";

const USAGE = `usage: node <skills>/audit-docs/scripts/unknown-names.ts [<document>…]
Lists the names in \`backticks\` and the app's words in 「brackets」 that stand nowhere outside the documents,
and the files that neither exist nor are named in the code. It doesn't read code blocks.
Without a document, it goes through all of them.`;
// 中にあっても、名前がある証しにならないファイル: 文書、文書のように書く仕様、何千ものパッケージの名前が並ぶもの、画像
const NOT_SEARCHED =
  /\.(?:md|png|ico)$|(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|openapi\.(?:json|ya?ml))$/;
const WORD = /[\p{L}\p{N}_$-]+/gu;
// ファイルの道のりや a.b.c も1つに数える。前後の引用符・かっこ・句読点は含めない
const NAME = /[\p{L}\p{N}_$@/.-]*[\p{L}\p{N}_$]/gu;

interface Mention {
  line: number;
  text: string;
  // 画面の言葉(「」の中)か、コードの名前(` の中)か
  label: boolean;
}

function mentionsOf(markdown: string): Mention[] {
  return linesOutsideBlocks(markdown).flatMap((content, i) => {
    const find = (text: string, pattern: RegExp, label: boolean) =>
      [...text.matchAll(pattern)].map((match) => ({ line: i + 1, text: match[1], label }));
    return [
      ...find(content, /`([^`]+)`/g, false),
      ...find(content.replaceAll(/`[^`]+`/g, ""), /「([^」]+)」/g, true),
    ];
  });
}

const topOf = (path: string) => path.split("/")[0];

// 名前が、リポジトリのファイルかフォルダを指すか。文書からの道のりでも、終わりの部分だけでもよい
function isPath(files: string[], from: string, name: string): boolean {
  const candidates = [".agents/skills", ".agents/stacks"].flatMap((folder) => {
    const path = name.replace(/^\.claude\/skills(?=\/|$)/, folder);
    return [path, posix.join(posix.dirname(from), path).replace(/\/$/, "")];
  });
  return files.some((file) =>
    candidates.some((candidate) => `/${file}/`.includes(`/${candidate}/`)),
  );
}

// ファイルの中身。フォルダ(リンクの先、サブモジュール)なら undefined
function readText(path: string, readFile: (path: string) => string): string | undefined {
  try {
    return readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EISDIR") return undefined;
    throw error;
  }
}

// from の文書の1つの言及から、文書の外にない名前を取り出す
type UnknownNames = (from: string, mention: Mention) => string[];

// 文書の外は、ここで1度だけ読む
function unknownNameFinder(shell: Shell, readFile: (path: string) => string): UnknownNames {
  // .claude/skills/ の下は、.agents/skills/ か .agents/stacks/ のスキルへのリンク
  const files = shell
    .read("git", ["ls-files"])
    .split("\n")
    .filter((path) => !path.startsWith(".claude/skills/"));
  const searched = files
    .filter((path) => !NOT_SEARCHED.test(path))
    .flatMap((path) => {
      const text = readText(path, readFile);
      return text === undefined ? [] : [{ path, text }];
    });
  const words = new Set(searched.flatMap(({ text }) => text.match(WORD) ?? []));
  const appText = searched
    .filter(({ path }) => !isTest(path))
    .map(({ text }) => text)
    .join("\n");
  const names = new Set(appText.match(NAME));
  const tops = new Set(files.map(topOf));
  const endings = new Set(files.map((path) => posix.extname(path)).filter(Boolean));
  const looksLikePath = (name: string) => endings.has(posix.extname(name)) || tops.has(topOf(name));
  // 道のりは、ばらばらの語があるだけでは、そのファイルがある証しにならないため、全体で探す。
  // コードにだけあるのは、git に入れないファイル等。テストは、ないファイルも書くため、見ない
  const inCode = (name: string) =>
    looksLikePath(name)
      ? names.has(name)
      : (name.match(WORD) ?? []).every((word) => words.has(word));
  return (from, { text, label }) => {
    if (label) return appText.includes(text) ? [] : [text];
    return (text.match(NAME) ?? []).filter((name) => !inCode(name) && !isPath(files, from, name));
  };
}

// 文書の中の、文書の外にない名前を挙げる言及を、1行ずつにする
function unknownMentions({ path, text }: Document, unknownIn: UnknownNames): string[] {
  return mentionsOf(text).flatMap((mention) => {
    const unknown = unknownIn(path, mention);
    if (unknown.length === 0) return [];
    const shown = mention.label ? `「${mention.text}」` : `\`${mention.text}\``;
    const parts = unknown[0] === mention.text ? "" : ` (${unknown.join(", ")})`;
    return [`${path}:${mention.line}: ${shown}${parts}`];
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
    const unknownIn = unknownNameFinder(shell, readFile);
    const documents = readDocuments(shell, parsed.positionals, readFile);
    const lines = documents.flatMap((document) => unknownMentions(document, unknownIn));
    for (const line of lines) console.log(line);
    console.log(`${lines.length} mentions of a name that stands nowhere outside the documents.`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
