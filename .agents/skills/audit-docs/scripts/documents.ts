// 文書(Markdown)を集める口と、読み方のうち、いくつかのスクリプトが使うもの
import type { Shell } from "../../working-rules/scripts/shell.ts";

export interface Document {
  path: string;
  text: string;
}

// paths が空なら、git が持つ全部
export function readDocuments(
  shell: Shell,
  paths: string[],
  readFile: (path: string) => string,
): Document[] {
  const chosen =
    paths.length > 0 ? paths : shell.read("git", ["ls-files", "*.md"]).split("\n").filter(Boolean);
  if (chosen.length === 0) throw new Error("git lists no *.md here");
  return chosen.map((path) => ({ path, text: readFile(path) }));
}

// 行ごとに分け、コードブロックの行は空にする。行の番号は変わらない
export function linesOutsideBlocks(markdown: string): string[] {
  let inside = false;
  return markdown.split("\n").map((line) => {
    const fence = /^\s*```/.test(line);
    if (fence) inside = !inside;
    return fence || inside ? "" : line;
  });
}
