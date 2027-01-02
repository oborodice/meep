import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./secret-file-names.ts";

const SHALLOW = "git rev-parse --is-shallow-repository";
const LOG =
  "git -c core.quotePath=false log --remotes=origin --tags -m --no-renames --diff-filter=A --name-only --format=commit %h HEAD";

// 新しい方から、commit bbb と aaa で足したファイル
const historyOf = (newer: string[], older: string[] = []) =>
  fakeShell([], {
    [SHALLOW]: "false",
    [LOG]: ["commit bbb", "", ...newer, "commit aaa", "", ...older].join("\n"),
  });

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it.each([
  ".dev.vars",
  ".dev.vars.production",
  ".env",
  "worker/.env.local",
  ".netrc",
  "credentials.json",
  "keys/id_ed25519",
  "server.pem",
  "old/Signing.KEY",
])("秘密の値を置くファイルの名前 %s を、足したコミットと出す", (name) => {
  expect(main([], historyOf(["README.md"], [name]))).toBe(0);
  expect(console.log).toHaveBeenCalledWith(`${name} (added in commit aaa)`);
});

it("何度も足した名前は、初めに足したコミットで1度だけ出す", () => {
  expect(main([], historyOf([".env"], [".env"]))).toBe(0);
  expect(vi.mocked(console.log).mock.calls).toEqual([
    ["Looked at 1 file names"],
    [".env (added in commit aaa)"],
  ]);
});

it("見本と、似ているだけの名前は、数に入れるだけにする", () => {
  const names = [
    ".dev.vars.example",
    ".env.sample",
    "worker/env.ts",
    "worker/image-keys.ts",
    "docs/id_rsa.md",
  ];
  expect(main([], historyOf(names))).toBe(0);
  expect(vi.mocked(console.log).mock.calls).toEqual([
    ["Looked at 5 file names"],
    ["None is named like a secret file"],
  ]);
});

it("履歴が途中で切れていれば、ないとは言わずに 1 で終わる", () => {
  const shell = fakeShell([], { [SHALLOW]: "true" });
  expect(main([], shell)).toBe(1);
  expect(shell.ran).toEqual([SHALLOW]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("a shallow clone"));
});

it.each([[["main"]], [["--all"]]])("引数が %j なら、何も読まずに、使い方を出して終わる", (args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
