import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./unknown-names.ts";

const FILES: Record<string, string> = {
  ".agents/skills/work/run.ts": "",
  ".agents/stacks/stack/a.ts": "",
  LICENSE: "",
  "docs/A.md": "",
  "docs/B.md": "`onlyInDocuments`",
  "openapi.yml": "onlyInSpec",
  "package-lock.json": '"left-pad"',
  "public/icon.png": "onlyInImage",
  "src/app.ts": 'import { saveNow } from "../src/lib/save.ts"; // local.ts',
  "src/lib/save.ts": 'export const saveNow = () => show("保存しました");',
  "src/lib/save.test.ts": 'it("古い言葉", () => saveLater("only.ts"));',
  "src/test/fake.ts": 'show("偽の言葉")',
};

// docs/A.md の中身を渡し、出した行を返す。最後は件数の行
function linesFor(text: string, args = ["docs/A.md"]): string[] {
  const shell = fakeShell([], {
    "git ls-files *.md": "docs/A.md\ndocs/B.md",
    // .claude/skills/ の下は、フォルダへのリンクで、読むと失敗する
    "git ls-files": [...Object.keys(FILES), ".claude/skills/work", "module"].join("\n"),
  });
  const readFile = (path: string) => {
    if (path === "docs/A.md") return text;
    if (path === "module") throw Object.assign(new Error("a folder"), { code: "EISDIR" });
    const content = FILES[path];
    if (content === undefined) throw new Error(`can't read ${path}`);
    return content;
  };
  expect(main(args, shell, readFile)).toBe(0);
  return vi.mocked(console.log).mock.calls.map(([line]) => String(line));
}
const unknownIn = (text: string) => linesFor(text).slice(0, -1);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it.each([
  ["コードにある名前", "`saveNow` and `saveNow()`"],
  ["テストにだけある名前", "`saveLater`"],
  ["ファイルの道のりと、その終わりの部分", "`src/lib/save.ts`, `lib/save.ts` and `save.ts`"],
  ["文書からの道のり", "`../src/lib/save.ts`"],
  ["フォルダ", "`src/lib/` and `../src/`"],
  [
    ".claude/skills/ を通した道のり",
    "`.claude/skills/work/run.ts`, `.claude/skills/stack/a.ts` and `.claude/skills/`",
  ],
  ["リポジトリのフォルダで始まらない道のりの、語がどれもコードにあるもの", "`/lib/save`"],
  ["リポジトリにはないが、コードにそのまま書いてあるファイル", "`local.ts`"],
  ["画面の言葉", "「保存しました」"],
  ["コードブロックの中", "```ts\n`gone`\n```"],
])("%sは出さない", (_, text) => {
  expect(unknownIn(text)).toEqual([]);
});

it.each([
  ["どこにもない名前", "`gone`", "`gone`"],
  ["一部だけがない名前", "`saveNow(gone)`", "`saveNow(gone)` (gone)"],
  ["語はどれもコードにあるが、ないファイル", "`lib.ts`", "`lib.ts`"],
  ["テストにだけ書いてある、ないファイル", "`only.ts`", "`only.ts`"],
  ["語はどれもコードにあるが、ないフォルダ", "`src/save/`", "`src/save/` (src/save)"],
  ["ほかの文書にだけある名前", "`onlyInDocuments`", "`onlyInDocuments`"],
  ["パッケージの一覧にだけある名前", "`left-pad`", "`left-pad`"],
  ["仕様にだけある名前", "`onlyInSpec`", "`onlyInSpec`"],
  ["画像にだけある名前", "`onlyInImage`", "`onlyInImage`"],
  ["テストにだけある画面の言葉", "「古い言葉」", "「古い言葉」"],
  ["テスト用のフォルダにだけある画面の言葉", "「偽の言葉」", "「偽の言葉」"],
  ["` の中の「」にある名前", "`「gone」`", "`「gone」` (gone)"],
])("%sは、場所と一緒に出す", (_, text, shown) => {
  expect(unknownIn(`# A\n\n${text}`)).toEqual([`docs/A.md:3: ${shown}`]);
});

it("文書を選ばなければ全部を見て、最後に数を出す", () => {
  expect(linesFor("`gone` and `lost`", [])).toEqual([
    "docs/A.md:1: `gone`",
    "docs/A.md:1: `lost`",
    "docs/B.md:1: `onlyInDocuments`",
    "3 mentions of a name that stands nowhere outside the documents.",
  ]);
});

it("ファイルを読めなければ、理由を出して 1 で終わる", () => {
  expect(main([], fakeShell(["git ls-files"]))).toBe(1);
  expect(console.error).toHaveBeenCalledWith("failed: git ls-files");
});

it("知らないフラグには、使い方を出す", () => {
  const shell = fakeShell([]);
  expect(main(["--all"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
