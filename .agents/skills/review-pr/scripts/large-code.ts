// 変更が足したか長くした、長い関数と大きいファイル。長いこと自体は指摘にならず、1つのことをするか、
// 1つの関心だけを持つかを、特に見る場所を挙げる
import { basename } from "node:path";
import { failureText } from "../../../../scripts/failure.ts";
import type { CodeFile } from "../../audit/scripts/code-files.ts";
import { functionsIn } from "../../audit/scripts/functions.ts";
import { codeLines } from "../../audit/scripts/tokens.ts";

// 長いとする行の数(コメントと空の行を除く)は、これより上。main(2026-12)では、テストを除いて14個ある
export const MAX_FUNCTION_LINES = 50;
// ファイルは、これより上。main(2026-12)のアプリの164個では、真ん中が28行で、これを超えるのは4つ
// (shared/db.ts の586行から、AppShell.svelte の214行まで)。いくつもの関心を持つようになった shared/db.ts は、
// 292行だったころから後の、伸ばした PR のどれでも挙がる。マージ済みの PR の新しいほうから200のうち、
// どれかのファイルが挙がるのは34。
// テストは入らない(change.ts が除く): テストのファイルは、確かめるファイルに合わせて分かれるため
export const MAX_FILE_LINES = 200;

interface Measured {
  name: string;
  lines: number;
  // 出すときの、場所と名前
  shown: string;
}

type Measure = (file: CodeFile) => Measured[];

const measureFunctions: Measure = (file) =>
  functionsIn(file).map(({ place, name, lines }) => ({ name, lines, shown: `${place} ${name}` }));

// 読めないファイルは、大きいとは言えないため出さない。測れなかったことは、長い関数のほうで1度だけ伝える
const measureFile: Measure = (file) => {
  try {
    return [{ name: basename(file.path), lines: codeLines(file), shown: file.path }];
  } catch {
    return [];
  }
};

// 名前から、行の数。同じ名前がいくつかあれば、いちばん大きいもの。
// 読めないファイルなら空にする: 前の中身が壊れていれば、今あるものは、どれも新しいものとして出る
function sizesIn(file: CodeFile, measure: Measure): Map<string, number> {
  const sizes = new Map<string, number>();
  try {
    for (const { name, lines } of measure(file)) {
      sizes.set(name, Math.max(lines, sizes.get(name) ?? 0));
    }
  } catch {
    return new Map();
  }
  return sizes;
}

// 前の行の数は、同じファイルの同じ名前から取る。なければ、ほかのファイルから消えた同じ名前から取る
// (移しただけのものを、足したと数えないため)。
// 1つのファイルに同じ名前(名前がない場合も)の長い関数がいくつもあれば、前のいちばん長いものを超えない限り、
// 伸びても足しても出ない。名前を変えたものは、足したものとして出る
function madeLarger(
  before: CodeFile[],
  after: CodeFile[],
  measure: Measure,
  maxLines: number,
): string[] {
  const old = new Map(before.map((file) => [file.path, sizesIn(file, measure)]));
  const now = new Map(after.map((file) => [file.path, sizesIn(file, measure)]));
  const movedSize = (name: string): number | undefined => {
    // 「(no name)」「(given to map)」は、名前ではない
    if (name.startsWith("(")) return undefined;
    const gone = [...old].flatMap(([path, sizes]) =>
      now.get(path)?.has(name) ? [] : (sizes.get(name) ?? []),
    );
    return gone.length === 0 ? undefined : Math.max(...gone);
  };
  const largeIn = (file: CodeFile): string[] =>
    measure(file).flatMap(({ name, lines, shown }) => {
      const size = old.get(file.path)?.get(name) ?? movedSize(name);
      if (lines <= maxLines || lines <= (size ?? 0)) return [];
      return `${lines} ${shown} (${size === undefined ? "new" : `was ${size}`})`;
    });
  return after.flatMap((file) => {
    try {
      return largeIn(file);
    } catch (error) {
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
