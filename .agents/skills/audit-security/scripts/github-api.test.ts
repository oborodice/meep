import { expect, it } from "vitest";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { readApi, readWholeList } from "./github-api.ts";

it("答えの JSON を読む", () => {
  const shell = fakeShell([], { "gh api repos/a/b": '{"id":1}' });
  expect(readApi(shell, "repos/a/b")).toEqual({ value: { id: 1 } });
});

it("中身のない答え(204)は、読めなかったのではなく、null とする", () => {
  expect(readApi(fakeShell([]), "repos/a/b")).toEqual({ value: null });
});

it("一覧は、全部のページを読んで、1つにつなげる", () => {
  const shell = fakeShell([], { "gh api --paginate --slurp repos/a/b/tags": "[[1,2],[3]]" });
  expect(readWholeList(shell, "repos/a/b/tags")).toEqual({ value: [1, 2, 3] });
});

it("読めなければ、gh がエラーの出力の最後の行に出す理由を返す", () => {
  const shell = fakeShell([]);
  shell.read = () => {
    throw new Error("Command failed: gh api repos/a/b\ngh: Not Found (HTTP 404)\n");
  };
  expect(readApi(shell, "repos/a/b")).toEqual({ problem: "gh: Not Found (HTTP 404)" });
  expect(readWholeList(shell, "repos/a/b")).toEqual({ problem: "gh: Not Found (HTTP 404)" });
});
