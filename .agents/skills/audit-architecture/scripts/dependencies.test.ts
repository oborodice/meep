import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import type { Settings } from "../../working-rules/scripts/settings.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main } from "./dependencies.ts";

let printed: string[];
beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const PACKAGES = JSON.stringify({
  imports: { "#shared/*": "./shared/*.ts" },
  dependencies: { used: "1", idle: "1" },
});
const SETTINGS: Settings = {
  runtimes: ["src", "worker"],
  shared: "shared",
  features: ["src/lib", "tools/all"],
};

// この files のリポジトリで動かし、見出し title の下の行を返す
function section(title: string, files: Record<string, string>, settings = SETTINGS): string[] {
  const { shell, readFile } = repository({ "package.json": PACKAGES, ...files });
  expect(main([], shell, readFile, () => settings)).toBe(0);
  const start = printed.indexOf(`\n## ${title}\n`);
  expect(start).not.toBe(-1);
  const length = printed.slice(start + 1).findIndex((line) => line.startsWith("\n## "));
  return printed.slice(start + 1, length === -1 ? undefined : start + 1 + length);
}

it("フォルダが、ほかのフォルダの何を読み込むかを並べる。features の中は、その下のフォルダごとに分け、テストは数えない", () => {
  const files = {
    "src/App.svelte": '<script>\nimport "./lib/a/x";\n</script>',
    "src/lib/a/x.ts": 'import type { S } from "#shared/s"; import "./deep/y";',
    "src/lib/a/deep/y.ts": 'import "../../b/z";',
    "src/lib/a/x.test.ts": 'import "../b/z.test-only";',
    "src/lib/b/z.ts": "",
    "shared/s.ts": "export type S = 1;",
  };
  expect(section("What each folder imports from others", files)).toEqual([
    "src",
    "  -> src/lib/a: src/lib/a/x.ts",
    "src/lib/a",
    "  -> shared (types only): shared/s.ts",
    "  -> src/lib/b: src/lib/b/z.ts",
  ]);
});

it("features はいくつあってもよく、ほかは2段目までを1つのまとまりにし、値も読み込む所は、型だけとは書かない", () => {
  const files = {
    "a.config.ts": 'import type { S } from "./shared/s";',
    "tools/all/one/scripts/x.ts": 'import "../../two/scripts/y";',
    "tools/all/two/scripts/y.ts": "",
    "worker/app/deep/z.ts": 'import type { S } from "#shared/s"; import { s } from "#shared/s";',
    "shared/s.ts": "",
  };
  expect(section("What each folder imports from others", files)).toEqual([
    ".",
    "  -> shared (types only): shared/s.ts",
    "tools/all/one",
    "  -> tools/all/two: tools/all/two/scripts/y.ts",
    "worker/app",
    "  -> shared: shared/s.ts",
  ]);
});

it("輪になって読み込み合うファイルを、輪ごとに1度だけ出す。型だけの輪は、動かすときに消えるため出さない", () => {
  const files = {
    "a.ts": 'import "./b";',
    "b.ts": 'import "./c";',
    "c.ts": 'import "./a"; import type { D } from "./d";',
    "d.ts": 'import "./c";',
  };
  expect(section("Files that import each other in a circle", files)).toEqual([
    "a.ts -> b.ts -> c.ts -> a.ts",
  ]);
});

it("ファイルが1つだけのフォルダを出す。テストは数えない", () => {
  const files = {
    "src/one/a.ts": "",
    "src/one/a.test.ts": "",
    "src/two/b.ts": "",
    "src/two/c.ts": "",
  };
  expect(section("Folders with a single file", files)).toEqual(["src/one/a.ts"]);
});

it("動かす所ごとに使うパッケージと、型だけかを出す", () => {
  const files = {
    "src/a.ts": 'import type { U } from "used";',
    "worker/b.ts": 'import "used/sub"; import type { T } from "used"; import "node:fs";',
  };
  expect(section("Packages by runtime", files)).toEqual([
    "src: used (types only)",
    "worker: node:fs, used",
  ]);
});

it("package.json にあるのに読み込まれないパッケージと、その逆を出す。動かす環境が持つものは除く", () => {
  const files = {
    "src/a.ts": 'import "missing"; import "node:fs";',
    "src/a.test.ts": 'import "used";',
  };
  expect(section("Packages in package.json that no file imports, tests included", files)).toEqual([
    "idle",
  ]);
  printed = [];
  expect(section("Packages that a file imports and package.json doesn't list", files)).toEqual([
    "missing",
  ]);
});

it("shared/ が外に出す名前ごとに、どこが使うかを出す", () => {
  const files = {
    "shared/s.ts": "export const both = 1; export const app = 1; export const none = 1;",
    "shared/t.ts": "export const whole = 1;",
    "src/a.ts": 'import { both, app } from "#shared/s";',
    "worker/b.ts": 'import { both } from "#shared/s"; import * as t from "#shared/t";',
  };
  expect(section("Who uses what shared/ exports", files)).toEqual([
    "shared/s.ts",
    "  both: src, worker",
    "  app: src",
    "  none: no file",
    "shared/t.ts",
    "  whole: worker",
  ]);
});

it("1つのほかのフォルダだけが読み込むファイルを出す。親のフォルダや一番上のファイルからだけのもの、動かす所のほかのファイルは出さない", () => {
  const files = {
    "src/App.svelte": '<script>\nimport "./lib/a/entry";\n</script>',
    "src/lib/a/entry.ts": 'import "../b/guest"; import "../b/shared";',
    "src/lib/b/guest.ts": "",
    "src/lib/b/shared.ts": "",
    "src/lib/b/user.ts": 'import "./shared";',
    "app.config.ts": 'import "./src/lib/b/set";',
    "src/lib/b/set.ts": "",
    "tools/all/one/x.ts": 'import "../../../scripts/y";',
    "scripts/y.ts": "",
  };
  expect(section("Files that only one other folder imports", files)).toEqual([
    "src/lib/b/guest.ts: src/lib/a",
  ]);
});

it("テストのほかはどこも読み込まないファイルを、テストが使うかと並べて出す。直接動かすスクリプトは出さない", () => {
  const files = {
    "src/entry.ts": 'import "./used";',
    "src/used.ts": "",
    "src/tried.ts": "",
    "src/tried.test.ts": 'import "./tried";',
    "scripts/run.ts": "if (import.meta.main) main();",
  };
  expect(section("Files that no code imports", files)).toEqual([
    "src/entry.ts: no file",
    "src/tried.ts: only tests",
  ]);
});

it("テストのほかはどこも読み込まない名前を、テストが使うかと並べて出す。スクリプトの main と、ファイルごと出したものは出さない", () => {
  const files = {
    "src/a.ts": "export const used = 1, tried = 1, idle = 1;",
    "src/whole.ts": "export const any = 1;",
    "src/b.ts": 'import { used } from "./a"; import * as whole from "./whole";',
    "src/a.test.ts": 'import { tried } from "./a";',
    "scripts/run.ts":
      "export function main() {}\nexport function decide() {}\nif (import.meta.main) main();",
    "scripts/plain.ts": "export const main = 1;",
    "scripts/unread.ts": 'import { other } from "./plain"; export const x = 1;',
  };
  expect(section("Exports that no other code imports", files)).toEqual([
    "src/a.ts tried: only tests",
    "src/a.ts idle: no file",
    "scripts/run.ts decide: no file",
    "scripts/plain.ts main: no file",
  ]);
});

it("features と同じ文字で始まるだけのフォルダは、分けない。読めないファイルは除く", () => {
  const files = {
    "src/library/a/x.ts": 'import "../b/y";',
    "src/library/b/y.ts": "",
    "src/broken.ts": "const = ;",
  };
  expect(section("What each folder imports from others", files)).toEqual(["(none)"]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Left out: src/broken.ts"));
});

it("CommonJS で外に出す名前は、見ていないと言う", () => {
  const files = { "a.js": "module.exports = { a: 1 };" };
  expect(section("Exports that no other code imports", files)).toEqual([
    "(left out: the exports in CommonJS, and their parameters, of a.js)",
  ]);
});

it("テスト用のフォルダから読み込むコードを出す", () => {
  const files = {
    "src/a.ts": 'import "./test/fake";',
    "src/a.test.ts": 'import "./test/fake";',
    "src/test/fake.ts": "",
  };
  expect(section("Code that imports from a test/ folder", files)).toEqual([
    "src/a.ts -> src/test/fake.ts",
  ]);
});

it("設定がなければ、一番上のフォルダのどれも見て、2段目までにまとめ、共有のフォルダのことは、出さなかったと言う", () => {
  const sectionOf = (title: string) =>
    section(title, { "a/b/c/d.js": 'require("../../../e/f/g");', "e/f/g.js": "" }, {});
  expect(sectionOf("What each folder imports from others")).toEqual(["a/b", "  -> e/f: e/f/g.js"]);
  printed = [];
  expect(sectionOf("Files that only one other folder imports")).toEqual(["e/f/g.js: a/b"]);
  printed = [];
  expect(sectionOf("Who uses what the shared folder exports")).toEqual([
    '(left out: .agents/project/settings.json names no "shared" folder)',
  ]);
});

it("何もない見出しには、ないと出す", () => {
  expect(section("Files that import each other in a circle", { "a.ts": "" })).toEqual(["(none)"]);
});

it("設定の形が違えば、理由を出して 1 で終わる", () => {
  const { shell, readFile } = repository({ "a.ts": "" });
  const wrong = () => {
    throw new Error("wrong form");
  };
  expect(main([], shell, readFile, wrong)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("wrong form");
});

it.each([[["src"]], [["--all"]]])("引数が %j なら、何も読まずに、使い方を出して終わる", (args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
