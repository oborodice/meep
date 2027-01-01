import { describe, expect, it } from "vitest";
import { forkPoint } from "./fork-point.ts";
import { fakeShell } from "./test/fake-shell.ts";

const FORK_POINT = "git merge-base --fork-point origin/next HEAD";

describe("forkPoint", () => {
  it("分かれたときの base の先頭を、改行を除いて返す", () => {
    expect(forkPoint(fakeShell([], { [FORK_POINT]: "abc123\n" }), "origin/next")).toBe("abc123");
  });

  it("見つからなければ、git が何を出していても、空を返す", () => {
    const shell = fakeShell([FORK_POINT], { [FORK_POINT]: "fatal: no such ref" });
    expect(forkPoint(shell, "origin/next")).toBe("");
  });
});
