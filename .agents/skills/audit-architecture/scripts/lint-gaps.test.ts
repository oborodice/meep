import { existsSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { repository } from "../../audit/scripts/test/repository.ts";
import { main } from "./lint-gaps.ts";

const refuse = (files: string[], regex: string) => ({
  files,
  rules: { "no-restricted-imports": ["error", { patterns: [{ regex }] }] },
});

// 初めと3つめの指定には、止め忘れた書き方がある
const CONFIG = JSON.stringify({
  overrides: [
    refuse(["src/**"], "^(\\.\\./)+worker/|^zod$"),
    refuse(["src/entry.ts"], "^zod"),
    refuse(["worker/app/**"], "^\\.\\./(v1(/|$)|trash\\.ts$)"),
    refuse(["worker/trash.ts"], "^\\./v1(/|$)"),
  ],
});
const FILES = {
  ".oxlintrc.json": CONFIG,
  "package.json": JSON.stringify({ dependencies: { zod: "1" }, devDependencies: { vite: "1" } }),
  "app.config.ts": "",
  "src/entry.ts": "",
  "src/lib/A.svelte": "",
  "src/lib/a.ts": "",
  "src/lib/a.test.ts": "",
  "src/test/b.ts": "",
  "worker/app/c.ts": "",
  "worker/trash.ts": "",
  "worker/v1/d.ts": "",
  "tests/e.test.ts": "",
};
const settings = () => ({ lintWithin: ["worker"] });

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const printed = () => vi.mocked(console.log).mock.calls.join("\n").split("\n");

// 本物を動かすのは、書き方ごとに止めるかを決めるのが oxlint だから。oxlint は、読むだけで何も変えない
it("本物の lint が止めない import を、結果が同じフォルダと、フォルダと違うファイルごとに出す", () => {
  const { shell, readFile } = repository(FILES);
  expect(main([], { ...shell, attempt: realShell.attempt }, readFile, settings)).toBe(0);
  const worker = "worker/, worker/app/, worker/trash.ts, worker/v1/";
  expect(printed()).toEqual([
    "./, worker/, worker/v1/",
    `  passes: app.config.ts, src/, tests/, ${worker}, zod, vite, node:fs`,
    "  passes only as: (none)",
    "src/, src/lib/",
    "  passes: app.config.ts, src/, tests/, vite, node:fs",
    "  passes only as: /worker, zod/sub",
    "worker/app/",
    "  passes: app.config.ts, src/, tests/, worker/, worker/app/, zod, vite, node:fs",
    "  passes only as: /worker/trash, /worker/trash.js",
    "src/entry.ts",
    `  passes: app.config.ts, src/, tests/, ${worker}, vite, node:fs`,
    "  passes only as: (none)",
    "worker/trash.ts",
    "  passes: app.config.ts, src/, tests/, worker/, worker/app/, worker/trash.ts, zod, vite, node:fs",
    "  passes only as: (none)",
  ]);
});

it("スキルを .claude/skills/ のリンクから読み込めば lint を通ることも、出す", () => {
  const { shell, readFile } = repository({
    ".oxlintrc.json": JSON.stringify({ overrides: [refuse(["scripts/**"], "/\\.agents(/|$)")] }),
    "package.json": "{}",
    "scripts/a.ts": "",
    ".agents/skills/audit/scripts/b.ts": "",
  });
  expect(main([], { ...shell, attempt: realShell.attempt }, readFile, settings)).toBe(0);
  const linked = "/.claude/skills";
  expect(printed()).toContain(
    `  passes only as: ${linked}, ${linked}/new-file, ${linked}/new-file.ts, ${linked}/new-file.js`,
  );
});

it("輪を止める規則があっても、書いたファイルどうしの輪は、止められた import に数えない", () => {
  const { shell, readFile } = repository({
    ".oxlintrc.json": JSON.stringify({
      plugins: ["import"],
      rules: { "import/no-cycle": "error" },
      overrides: [refuse(["b/**"], "/a/")],
    }),
    "package.json": "{}",
    "a/a.ts": "",
    "b/b.ts": "",
  });
  expect(main([], { ...shell, attempt: realShell.attempt }, readFile, settings)).toBe(0);
  expect(printed()).toEqual([
    "a/",
    "  passes: a/, b/, node:fs",
    "  passes only as: (none)",
    "b/",
    "  passes: b/, node:fs",
    "  passes only as: /a",
  ]);
});

it("設定がなければ、フォルダの中のものを1つずつは試さない", () => {
  const { shell, readFile } = repository(FILES);
  expect(main([], { ...shell, attempt: realShell.attempt }, readFile, () => ({}))).toBe(0);
  expect(printed()).toContain("  passes: app.config.ts, src/, tests/, worker/, zod, vite, node:fs");
});

it("lint の設定のファイルがなければ、そう言って 1 で終わる", () => {
  const { shell, readFile } = repository({ "a.ts": "" });
  expect(main([], shell, readFile, settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith("there is no .oxlintrc.json here to try out");
});

it.each([
  ["言葉を残して止まれば、その言葉", "bad config", "bad config"],
  ["何も残さずに止まれば、止められたこと", "", "it was stopped"],
])("oxlint が%sを出して 1 で終わり、書いたファイルを残さない", (_, output, reason) => {
  const { shell, readFile } = repository(FILES);
  const folders: string[] = [];
  const attempt: Shell["attempt"] = (_command, _args, cwd = "") => {
    folders.push(cwd);
    expect(existsSync(`${cwd}/src/lib/A.svelte`)).toBe(true);
    return { succeeded: false, output, stopped: false };
  };
  expect(main([], { ...shell, attempt }, readFile, settings)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringMatching(`^oxlint didn't run: .*${reason}`),
  );
  expect(folders.map((folder) => existsSync(folder))).toEqual([false]);
});

it("引数を渡すと、何もせずに使い方を出す", () => {
  const shell = fakeShell([]);
  expect(main(["src"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
