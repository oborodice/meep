import { expect, it } from "vitest";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { linesOutsideBlocks, readDocuments } from "./documents.ts";

const readFile = (path: string) => `text of ${path}`;

it("選んだ文書だけを読む", () => {
  const shell = fakeShell([]);
  expect(readDocuments(shell, ["docs/a.md"], readFile)).toEqual([
    { path: "docs/a.md", text: "text of docs/a.md" },
  ]);
  expect(shell.ran).toEqual([]);
});

it("選ばなければ、git が持つ Markdown を全部読む", () => {
  const shell = fakeShell([], { "git ls-files *.md": "README.md\ndocs/a.md" });
  expect(readDocuments(shell, [], readFile).map(({ path }) => path)).toEqual([
    "README.md",
    "docs/a.md",
  ]);
});

it("1つもなければ、何もない結果にせず、投げる", () => {
  expect(() => readDocuments(fakeShell([]), [], readFile)).toThrow("git lists no *.md here");
});

it("コードブロックの行を空にし、行の数は変えない。字下げしたブロックも同じ", () => {
  const markdown = "a\n```ts\nb\n```\nc\n  ```console\n  d\n  ```\ne";
  expect(linesOutsideBlocks(markdown)).toEqual(["a", "", "", "", "c", "", "", "", "e"]);
});
