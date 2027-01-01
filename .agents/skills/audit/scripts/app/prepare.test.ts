import { expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { build, main } from "./prepare.ts";

const MIGRATE = "npm run -s db:migrate";
const BUILD_AS_A = "env MEEP_BUILD_ID=a npx vite build --mode preview";

it("手元のデータの形をそろえてから、いつもの名前でビルドする", () => {
  const shell = fakeShell([]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  expect(main([], shell)).toBe(0);
  expect(shell.ran).toEqual([MIGRATE, BUILD_AS_A]);
});

it("--empty なら、先に手元のデータを消す", () => {
  const shell = fakeShell([]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  expect(main(["--empty"], shell)).toBe(0);
  expect(shell.ran).toEqual(["rm -rf .cloudflare/state", MIGRATE, BUILD_AS_A]);
});

it("途中で失敗したら、先へ進まず、理由を出して 1 で終わる", () => {
  const shell = fakeShell([MIGRATE]);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main([], shell)).toBe(1);
  expect(shell.ran).toEqual([MIGRATE]);
  expect(error).toHaveBeenCalledWith(`failed: ${MIGRATE}`);
});

it.each([
  ["引数がある", ["b"]],
  ["知らないフラグがある", ["--clean"]],
])("%sときは、何もせずに使い方を出す", (_, args) => {
  const shell = fakeShell([]);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(error).toHaveBeenCalledWith(expect.stringContaining("usage: "));
});

it("ほかの名前でも、ほかのフォルダでもビルドできる", () => {
  const shell = fakeShell([]);
  build("b", shell, "/old");
  expect(shell.ran).toEqual(["(/old) env MEEP_BUILD_ID=b npx vite build --mode preview"]);
});
