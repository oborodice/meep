// 変更が足したか長くした、長い関数。長いこと自体は指摘にならず、1つのことをするかを、特に見る場所を挙げる
import { failureText } from "../../../../scripts/failure.ts";
import type { CodeFile } from "../../audit/scripts/code-files.ts";
import { functionsIn } from "../../audit/scripts/functions.ts";

// 長いとする行の数(コメントと空の行を除く)は、これより上。main(2026-12)では、テストを除いて約15個ある
export const MAX_LINES = 50;

// 名前から、行の数。同じ名前がいくつかあれば、いちばん大きいもの。
// 読めないファイルなら空にする: 前の中身が壊れていれば、今ある関数は、どれも新しいものとして出る
function sizesIn(file: CodeFile): Map<string, number> {
  const sizes = new Map<string, number>();
  try {
    for (const { name, lines } of functionsIn(file)) {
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
// 伸びても足しても出ない
export function longFunctions(before: CodeFile[], after: CodeFile[]): string[] {
  const old = new Map(before.map((file) => [file.path, sizesIn(file)]));
  const now = new Map(after.map((file) => [file.path, sizesIn(file)]));
  const movedSize = (name: string): number | undefined => {
    // 「(no name)」「(given to map)」は、名前ではない
    if (name.startsWith("(")) return undefined;
    const gone = [...old].flatMap(([path, sizes]) =>
      now.get(path)?.has(name) ? [] : (sizes.get(name) ?? []),
    );
    return gone.length === 0 ? undefined : Math.max(...gone);
  };
  const longIn = (file: CodeFile): string[] =>
    functionsIn(file).flatMap(({ place, name, lines }) => {
      const size = old.get(file.path)?.get(name) ?? movedSize(name);
      if (lines <= MAX_LINES || lines <= (size ?? 0)) return [];
      return `${lines} ${place} ${name} (${size === undefined ? "new" : `was ${size}`})`;
    });
  return after.flatMap((file) => {
    try {
      return longIn(file);
    } catch (error) {
      // 関数の長さは、手がかりでしかない。壊れたファイルが1つあっても、レビューは止めない
      return `not measured, since it can't be parsed: ${failureText(error)}`;
    }
  });
}
