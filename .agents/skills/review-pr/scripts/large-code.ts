// 変更が足したか大きくした、長い関数と、大きいファイルとフォルダ。大きいこと自体は指摘にならず、1つのことをするか、
// 1つの関心や仕事だけを持つかを、特に見る場所を挙げる
import { basename } from "node:path";
import { failureText } from "../../working-rules/scripts/failure.ts";
import { NoPackage } from "../../working-rules/scripts/project.ts";
import {
  type CodeFile,
  type Folder,
  MAX_FOLDER_FILES,
} from "../../audit/scripts/code/code-files.ts";
import { functionsIn } from "../../audit/scripts/code/functions.ts";
import { codeLines } from "../../audit/scripts/code/tokens.ts";

// 長いとする行の数(コメントと空の行を除く)は、これより上。main(2026-12)では、テストを除いて14個ある
export const MAX_FUNCTION_LINES = 50;
// ファイルは、これより上。決めたとき(2026-12)のアプリの164個では、真ん中が28行で、これを超えるのは4つ
// (586行から214行まで)。いくつもの関心を持つようになったファイル(後でいくつかに分けた)は、
// 292行だったころから後の、伸ばした PR のどれでも挙がった。マージ済みの PR の新しいほうから200のうち、
// どれかのファイルが挙がるのは34。
// テストは入らない(change.ts が除く): テストのファイルは、確かめるファイルに合わせて分かれるため
export const MAX_FILE_LINES = 200;

interface Measured {
  name: string;
  size: number;
  // 出すときの、場所と名前
  shown: string;
}

type Measure<T> = (item: T) => Measured[];

const measureFunctions: Measure<CodeFile> = (file) =>
  functionsIn(file).map(({ place, name, lines }) => ({
    name,
    size: lines,
    shown: `${place} ${name}`,
  }));

// 読めないファイルは、大きいとは言えないため出さない。測れなかったことは、長い関数のほうで1度だけ伝える
const measureFile: Measure<CodeFile> = (file) => {
  try {
    return [{ name: basename(file.path), size: codeLines(file), shown: file.path }];
  } catch {
    return [];
  }
};

const measureFolder: Measure<Folder> = ({ path, files }) => [
  { name: basename(path), size: files, shown: path },
];

// 名前から、大きさ。同じ名前がいくつかあれば、いちばん大きいもの。
// 読めないファイルなら空にする: 前の中身が壊れていれば、今あるものは、どれも新しいものとして出る
function sizesIn<T>(item: T, measure: Measure<T>): Map<string, number> {
  const sizes = new Map<string, number>();
  try {
    for (const { name, size } of measure(item)) {
      sizes.set(name, Math.max(size, sizes.get(name) ?? 0));
    }
  } catch {
    return new Map();
  }
  return sizes;
}

// 前の大きさは、同じファイル(フォルダなら、そのもの)の同じ名前から取る。なければ、ほかのファイルから消えた同じ名前から取る
// (移しただけのものを、足したと数えないため)。
// 1つのファイルに同じ名前(名前がない場合も)の長い関数がいくつもあれば、前のいちばん長いものを超えない限り、
// 伸びても足しても出ない。名前を変えたものは、足したものとして出る
function madeLarger<T extends { path: string }>(
  before: T[],
  after: T[],
  measure: Measure<T>,
  max: number,
): string[] {
  const old = new Map(before.map((item) => [item.path, sizesIn(item, measure)]));
  const now = new Map(after.map((item) => [item.path, sizesIn(item, measure)]));
  const movedSize = (name: string): number | undefined => {
    // 「(no name)」「(given to map)」は、名前ではない
    if (name.startsWith("(")) return undefined;
    const gone = [...old].flatMap(([path, sizes]) =>
      now.get(path)?.has(name) ? [] : (sizes.get(name) ?? []),
    );
    return gone.length === 0 ? undefined : Math.max(...gone);
  };
  const largeIn = (item: T): string[] =>
    measure(item).flatMap(({ name, size, shown }) => {
      const oldSize = old.get(item.path)?.get(name) ?? movedSize(name);
      if (size <= max || size <= (oldSize ?? 0)) return [];
      return `${size} ${shown} (${oldSize === undefined ? "new" : `was ${oldSize}`})`;
    });
  return after.flatMap((item) => {
    try {
      return largeIn(item);
    } catch (error) {
      if (error instanceof NoPackage) throw error;
      // 大きさは、手がかりでしかない。壊れたファイルが1つあっても、レビューは止めない
      return `not measured, since it can't be parsed: ${failureText(error)}`;
    }
  });
}

export const longFunctions = (before: CodeFile[], after: CodeFile[]): string[] =>
  madeLarger(before, after, measureFunctions, MAX_FUNCTION_LINES);

// クラスとストアは別に測らない: 大きいものは、それを置いた大きいファイルと一緒に挙がる
export const largeFiles = (before: CodeFile[], after: CodeFile[]): string[] =>
  madeLarger(before, after, measureFile, MAX_FILE_LINES);

export const largeFolders = (before: Folder[], after: Folder[]): string[] =>
  madeLarger(before, after, measureFolder, MAX_FOLDER_FILES);
