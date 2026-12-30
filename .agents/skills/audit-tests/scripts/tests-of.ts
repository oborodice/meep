// コードのファイルを確かめるテストを見つける
import { importedPath, type ReadFile } from "../../audit/scripts/code/code-files.ts";

// 名前がそのファイルのものであるテスト(MemoCard.svelte なら、隣の MemoCard.browser.test.ts 等)。
// リポジトリの一番上のファイルのものは、tests/ にある(docs/ARCHITECTURE.md)
export function ownTests(source: string, files: string[]): string[] {
  const beside = source.includes("/") ? source : `tests/${source}`;
  const name = beside.replace(/(?:\.svelte)?\.ts$|\.svelte$/, "");
  return files.filter(
    (path) =>
      path.startsWith(`${name}.`) &&
      path.endsWith(".test.ts") &&
      !path.slice(name.length + 1).includes("/"),
  );
}

const imports = (text: string): string[] =>
  [...text.matchAll(/\b(?:from|import)\s*\(?\s*"([.#][^"]*)"/g)].map(([, to]) => to);

// 自分のテストがなければ、直に import しているテスト
export function testsFor(source: string, files: string[], readFile: ReadFile): string[] {
  const own = ownTests(source, files);
  if (own.length > 0) return own;
  const known = new Set([source]);
  return files.filter(
    (path) =>
      path.endsWith(".test.ts") &&
      imports(readFile(path)).some((to) => importedPath(path, to, known) === source),
  );
}
