import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./build-release.ts";

const TOP = { "git rev-parse --show-toplevel": "/repo" };
const BUILD = "env MEEP_BUILD_ID=a npx vite build --mode preview";
const REMOVE = "git -C /repo worktree remove --force /old";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("タグの版を、その版のパッケージでビルドし、今のビルドと置き換えて、後を片付ける", () => {
  const shell = fakeShell([], TOP);
  expect(main(["v1.2.3"], shell, () => "/old")).toBe(0);
  expect(shell.ran).toEqual([
    "git rev-parse --show-toplevel",
    "(/repo) npm run -s db:migrate",
    "git -C /repo worktree add -q --detach /old v1.2.3",
    "(/old) npm ci --loglevel=error --ignore-scripts",
    `(/old) ${BUILD}`,
    "rm -rf /repo/.cloudflare/output",
    "cp -R /old/.cloudflare/output /repo/.cloudflare/output",
    REMOVE,
  ]);
});

it("ビルドが落ちたら、今のビルドは残し、理由を出して 1 で終わる", () => {
  const shell = fakeShell([BUILD], TOP);
  expect(main(["v1.2.3"], shell, () => "/old")).toBe(1);
  expect(shell.ran.slice(-2)).toEqual([`(/old) ${BUILD}`, REMOVE]);
  expect(console.error).toHaveBeenCalledWith(`failed: ${BUILD}`);
});

it.each([
  ["引数がない", []],
  ["引数が多い", ["v1.2.3", "v1.2.4"]],
  ["知らないフラグがある", ["--tag", "v1.2.3"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([], TOP);
  expect(main(args, shell, () => "/old")).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
