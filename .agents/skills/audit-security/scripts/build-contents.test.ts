import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./build-contents.ts";

const TOP = { "git rev-parse --show-toplevel": "/repo" };

// 一時的な worktree(取り出した見本だけがある)と、出力の写しを置くフォルダ
let worktree: string;
let folder: string;
beforeEach(() => {
  worktree = mkdtempSync(join(tmpdir(), "worktree-"));
  folder = mkdtempSync(join(tmpdir(), "folder-"));
  writeFileSync(join(worktree, ".dev.vars.example"), "# 見本\nONE='change-me'\nTWO='too'\n");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  for (const dir of [worktree, folder]) rmSync(dir, { recursive: true, force: true });
});

// ビルドの出力の写しに、このファイルがあることにする(写すコマンドは、偽のシェルでは何もしない)
function built(files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    const file = join(folder, "output", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
}
const run = (shell = fakeShell([], TOP)) => main([folder], shell, () => worktree);
const printed = () => vi.mocked(console.log).mock.calls.map(([line]) => line as string);

it("今のコミットを、別の worktree でデプロイと同じにビルドし、出力を写して、後を片付ける", () => {
  built({ "index.html": "" });
  const shell = fakeShell([], TOP);
  expect(run(shell)).toBe(0);
  expect(shell.ran).toEqual([
    "git rev-parse --show-toplevel",
    `git -C /repo worktree add -q --detach ${worktree} HEAD`,
    `(${worktree}) npm ci --loglevel=error --ignore-scripts`,
    `(${worktree}) npm run build`,
    `rm -rf ${folder}/output`,
    `mkdir -p ${folder}`,
    `cp -R ${worktree}/.cloudflare/output ${folder}/output`,
    `git -C /repo worktree remove --force ${worktree}`,
  ]);
});

it("時間のかかる所の前に、待つことを標準エラーに出す", () => {
  const shell = fakeShell(["npm ci --loglevel=error --ignore-scripts"], TOP);
  run(shell);
  expect(vi.mocked(console.error).mock.calls[0]).toEqual([
    expect.stringMatching(/^Installing the packages and building: about a minute/),
  ]);
});

it("ビルドの前に、秘密の値のファイルを、見本の形で、値をほかにないものに替えて置く", () => {
  built({ "index.html": "" });
  const shell = fakeShell([], TOP);
  const { read } = shell;
  const atBuild: string[] = [];
  shell.read = (command, args, cwd) => {
    if (args[1] === "build") {
      for (const name of [".dev.vars", ".dev.vars.production", ".env"]) {
        atBuild.push(readFileSync(join(worktree, name), "utf8"));
      }
    }
    return read(command, args, cwd);
  };
  run(shell);
  expect(atBuild).toEqual([
    "# 見本\nONE='audit.dev.vars-ONE'\nTWO='audit.dev.vars-TWO'\n",
    "# 見本\nONE='audit.dev.vars.production-ONE'\nTWO='audit.dev.vars.production-TWO'\n",
    "# 見本\nONE='audit.env-ONE'\nTWO='audit.env-TWO'\n",
  ]);
});

it("出力のファイルを全部並べ、秘密の値を持つもの・ソースマップ・テストに印を付ける", () => {
  built({
    "a.js": "1",
    "b.js": "x='audit.dev.vars.production-TWO'",
    "sub/c.js": "//# sourceMappingURL=c.js.map",
    "sub/c.js.map": "{}",
    "sub/d.test.js": "",
  });
  expect(run()).toBe(0);
  expect(printed()).toEqual([
    `${folder}/output`,
    "  a.js (1 bytes)",
    "  b.js (33 bytes) [HOLDS TWO of .dev.vars.production]",
    "  sub/c.js (29 bytes) [names a source map]",
    "  sub/c.js.map (2 bytes) [source map]",
    "  sub/d.test.js (0 bytes) [test]",
  ]);
});

it("出力が空なら、何もなかったとは言わずに 1 で終わる", () => {
  mkdirSync(join(folder, "output"));
  expect(run()).toBe(1);
  expect(console.error).toHaveBeenCalledWith(`${folder}/output is empty`);
});

it("見本から秘密の値の名前を読めなければ、ビルドせずに 1 で終わる", () => {
  writeFileSync(join(worktree, ".dev.vars.example"), "# 何もない\n");
  const shell = fakeShell([], TOP);
  expect(run(shell)).toBe(1);
  expect(shell.ran.some((command) => command.endsWith("npm run build"))).toBe(false);
  expect(console.error).toHaveBeenCalledWith(".dev.vars.example names no secret");
});

it("ビルドが落ちたら、前の写しは残し、worktree を片付けて、理由を出して 1 で終わる", () => {
  built({ "index.html": "" });
  const build = `(${worktree}) npm run build`;
  const shell = fakeShell(["npm run build"], TOP);
  expect(run(shell)).toBe(1);
  expect(shell.ran.slice(-2)).toEqual([build, `git -C /repo worktree remove --force ${worktree}`]);
  expect(existsSync(join(folder, "output"))).toBe(true);
  expect(console.error).toHaveBeenCalledWith("failed: npm run build");
});

it.each([
  ["引数がない", []],
  ["引数が多い", ["/a", "/b"]],
  ["知らないフラグがある", ["--keep", "/a"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([], TOP);
  expect(main(args, shell, () => worktree)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
