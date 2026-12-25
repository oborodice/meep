import { describe, expect, it } from "vitest";
import { readList } from "./github-list.ts";
import { fakeShell } from "./test/fake-shell.ts";

const COMMAND = "gh api repos/{owner}/{repo}/labels --paginate --jq .[] | {name}";

describe("readList", () => {
  it("最後のページまで読み、1行を1件として返す", () => {
    const shell = fakeShell([], { [COMMAND]: '{"name":"bug"}\n{"name":"a\\nb"}' });
    expect(readList(shell, "labels", ".[] | {name}")).toEqual([{ name: "bug" }, { name: "a\nb" }]);
  });

  it("1件もなければ、空を返す", () => {
    expect(readList(fakeShell([]), "labels", ".[] | {name}")).toEqual([]);
  });

  it("読めなければ、空とせずに投げる", () => {
    expect(() => readList(fakeShell([COMMAND]), "labels", ".[] | {name}")).toThrow(
      `failed: ${COMMAND}`,
    );
  });
});
