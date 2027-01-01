// コードのファイルを確かめるテストを見つける
import { posix } from "node:path";
import { isTestFile, type ReadFile } from "../../audit/scripts/code/code-files.ts";
import { importedPathIn } from "../../audit/scripts/code/import-paths.ts";

// path(拡張子なし)のファイルのテストを置く所。隣か、その __tests__/ か、一番上の tests/・test/ の、同じ道のりの所
// (一番上の src/ 等を省いた道のりでもよい)
function placesOf(path: string): string[] {
  const { dir, base } = posix.parse(path);
  const below = [path, ...(dir === "" ? [] : [path.replace(/^[^/]+\//, "")])];
  return [
    path,
    posix.join(dir, "__tests__", base),
    ...["tests", "test"].flatMap((folder) => below.map((inside) => `${folder}/${inside}`)),
  ];
}

// 名前がそのファイルのものであるテスト。隣にあるものは、名前の後に何か付いてもよい(MemoCard.svelte の MemoCard.browser.test.ts 等)
export function ownTests(source: string, files: string[]): string[] {
  const name = source.replace(/(?:\.svelte)?\.[cm]?[jt]sx?$|\.svelte$/, "");
  const isOf = (start: string, path: string) => {
    const rest = path.startsWith(`${start}.`) ? path.slice(start.length) : "/";
    return !rest.includes("/") && (start === name || /^\.\w+\.\w+$/.test(rest));
  };
  const starts = placesOf(name);
  return files.filter((path) => isTestFile(path) && starts.some((start) => isOf(start, path)));
}

const imports = (text: string): string[] =>
  [...text.matchAll(/\b(?:from|import|require)\s*\(?\s*["']([^"']+)["']/g)].map(([, to]) => to);

// 自分のテストがなければ、直に import しているテスト
export function testsFor(source: string, files: string[], readFile: ReadFile): string[] {
  const own = ownTests(source, files);
  if (own.length > 0) return own;
  const importedPath = importedPathIn(new Set([source]), readFile);
  return files.filter(
    (path) =>
      isTestFile(path) && imports(readFile(path)).some((to) => importedPath(path, to) === source),
  );
}
