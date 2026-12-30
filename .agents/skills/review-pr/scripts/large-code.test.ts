import { describe, expect, it } from "vitest";
import { MAX_FOLDER_FILES } from "../../audit/scripts/code/code-files.ts";
import {
  largeFiles,
  largeFolders,
  longFunctions,
  MAX_FILE_LINES,
  MAX_FUNCTION_LINES,
} from "./large-code.ts";

const code = (path: string, name: string, lines: number) => ({
  path,
  source: `function ${name}() {\n${"a;\n".repeat(lines - 2)}}`,
});
const LONG = MAX_FUNCTION_LINES + 1;

it("足した関数は、決まった行の数を超えるものだけを返す", () => {
  const after = [code("a.ts", "short", MAX_FUNCTION_LINES), code("b.ts", "long", LONG)];
  expect(longFunctions([], after)).toEqual([`${LONG} b.ts:1 long (new)`]);
});

it("前からある長い関数は、行が増えたものだけを、前の数と一緒に返す", () => {
  const before = [
    code("a.ts", "grown", LONG),
    code("b.ts", "same", LONG),
    code("c.ts", "cut", LONG + 2),
  ];
  const after = [
    code("a.ts", "grown", LONG + 1),
    code("b.ts", "same", LONG),
    code("c.ts", "cut", LONG),
  ];
  expect(longFunctions(before, after)).toEqual([`${LONG + 1} a.ts:1 grown (was ${LONG})`]);
});

it("別のファイルへ移しただけの関数は返さない。元のファイルが残っても、消えても同じ", () => {
  const before = [code("a.ts", "moved", LONG)];
  const after = [code("b.ts", "moved", LONG)];
  expect(longFunctions(before, after)).toEqual([]);
  expect(longFunctions(before, [code("a.ts", "kept", 3), ...after])).toEqual([]);
});

it("いくつかのファイルから消えた名前なら、いちばん長いものから移したと見なす", () => {
  const before = [code("a.ts", "moved", 3), code("b.ts", "moved", LONG), code("c.ts", "moved", 4)];
  expect(longFunctions(before, [code("d.ts", "moved", LONG)])).toEqual([]);
});

it("同じファイルに前からあれば、ほかのファイルから消えた同じ名前とは比べない", () => {
  const before = [code("a.ts", "main", LONG), code("b.ts", "main", LONG + 5)];
  expect(longFunctions(before, [code("a.ts", "main", LONG + 1)])).toEqual([
    `${LONG + 1} a.ts:1 main (was ${LONG})`,
  ]);
});

it("ほかのファイルに今もある同じ名前の関数とは、比べない", () => {
  const other = code("a.ts", "main", LONG + 1);
  expect(longFunctions([other], [other, code("b.ts", "main", LONG)])).toEqual([
    `${LONG} b.ts:1 main (new)`,
  ]);
});

it("名前のない関数は、ほかのファイルから移したものと見なさない", () => {
  const unnamed = (path: string, lines: number) => ({
    path,
    source: `export default () => {\n${"a;\n".repeat(lines - 2)}};`,
  });
  expect(longFunctions([unnamed("a.ts", LONG + 1)], [unnamed("b.ts", LONG)])).toEqual([
    `${LONG} b.ts:1 (no name) (new)`,
  ]);
});

it("1つのファイルに同じ名前がいくつかあれば、いちばん長いものと比べる", () => {
  const both = {
    path: "a.ts",
    source: [code("", "same", 3), code("", "same", LONG), code("", "same", 4)]
      .map(({ source }) => source)
      .join("\n"),
  };
  expect(longFunctions([both], [both])).toEqual([]);
});

it("読めないファイルがあっても止まらず、測れなかったことを、ほかの結果と並べる", () => {
  const broken = { path: "b.ts", source: "const = ;" };
  const [unread, ...others] = longFunctions([broken], [broken, code("a.ts", "long", LONG)]);
  expect(unread).toMatch(/^not measured.*b\.ts/);
  expect(others).toEqual([`${LONG} a.ts:1 long (new)`]);
});

it("前の中身だけが読めなければ、今ある長い関数を、新しいものとして返す", () => {
  const before = { path: "a.ts", source: "const = ;" };
  expect(longFunctions([before], [code("a.ts", "long", LONG)])).toEqual([
    `${LONG} a.ts:1 long (new)`,
  ]);
});

describe("大きいファイル", () => {
  // コメントと空の行は、数えない
  const file = (path: string, lines: number) => ({
    path,
    source: `// a\n\n${"a;\n".repeat(lines)}`,
  });
  const LARGE = MAX_FILE_LINES + 1;

  it("足したファイルは、決まった行の数を超えるものだけを返す", () => {
    const after = [file("a.ts", MAX_FILE_LINES), file("b.ts", LARGE)];
    expect(largeFiles([], after)).toEqual([`${LARGE} b.ts (new)`]);
  });

  it("前からある大きいファイルは、行が増えたものだけを、前の数と一緒に返す", () => {
    const before = [file("a.ts", LARGE), file("b.ts", LARGE), file("c.ts", LARGE + 2)];
    const after = [file("a.ts", LARGE + 1), file("b.ts", LARGE), file("c.ts", LARGE)];
    expect(largeFiles(before, after)).toEqual([`${LARGE + 1} a.ts (was ${LARGE})`]);
  });

  it("読めないファイルは返さない。前の中身だけが読めなければ、新しいものとして返す", () => {
    const broken = { path: "a.ts", source: `const = ;${"\na;".repeat(LARGE)}` };
    expect(largeFiles([], [broken])).toEqual([]);
    expect(largeFiles([broken], [file("a.ts", LARGE)])).toEqual([`${LARGE} a.ts (new)`]);
  });

  it("別のフォルダへ移しただけのファイルは返さず、移して伸ばしたものは、前の数と一緒に返す", () => {
    const before = [file("a/x.ts", LARGE)];
    expect(largeFiles(before, [file("b/x.ts", LARGE)])).toEqual([]);
    expect(largeFiles(before, [file("b/x.ts", LARGE + 1)])).toEqual([
      `${LARGE + 1} b/x.ts (was ${LARGE})`,
    ]);
  });
});

describe("大きいフォルダ", () => {
  const folder = (path: string, files: number) => ({ path, files });
  const LARGE = MAX_FOLDER_FILES + 1;

  it("決まった数を超えるフォルダのうち、足したものと、ファイルが増えたものだけを返す", () => {
    const before = [
      folder("up-to", MAX_FOLDER_FILES - 1),
      folder("src/over", MAX_FOLDER_FILES),
      folder("same", LARGE),
      folder("cut", LARGE + 1),
    ];
    const after = [
      folder("up-to", MAX_FOLDER_FILES),
      folder("src/over", LARGE),
      folder("same", LARGE),
      folder("cut", LARGE),
      folder("added", LARGE),
    ];
    expect(largeFolders(before, after)).toEqual([
      `${LARGE} src/over (was ${MAX_FOLDER_FILES})`,
      `${LARGE} added (new)`,
    ]);
  });

  it("別の場所へ移しただけのフォルダは返さない", () => {
    expect(largeFolders([folder("a/x", LARGE)], [folder("b/x", LARGE)])).toEqual([]);
  });
});
