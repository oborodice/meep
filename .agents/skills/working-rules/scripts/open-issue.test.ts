import { beforeEach, expect, it, vi } from "vitest";
import { main } from "./open-issue.ts";
import { fakeShell } from "./test/fake-shell.ts";

const OPEN =
  "gh api repos/{owner}/{repo}/issues -F body=@body.md -f title=題 -f labels[]=bug --jq .html_url";
const URL = "https://github.com/owner/repo/issues/42";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("題と本文とラベルで issue を開き、その場所を出す", () => {
  const shell = fakeShell([], { [OPEN]: `${URL}\n` });
  expect(main(["--label", "bug", "body.md", "題"], shell)).toBe(0);
  expect(shell.ran).toEqual([OPEN]);
  expect(console.log).toHaveBeenCalledWith(URL);
});

it("GitHub に断られれば、場所を出さずに、わけを出して 1 で終わる", () => {
  const shell = fakeShell([OPEN], { [OPEN]: "Validation Failed" });
  expect(main(["--label", "bug", "body.md", "題"], shell)).toBe(1);
  expect(console.log).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Validation Failed"));
});

it.each([
  ["ラベルがない", ["body.md", "題"]],
  ["ほかのラベル", ["--label", "question", "body.md", "題"]],
  ["空のラベル", ["--label=", "body.md", "題"]],
  ["題がない", ["--label", "bug", "body.md"]],
  ["引数が多い", ["--label", "bug", "body.md", "題", "副題"]],
])("%sなら、何も送らずに、使い方を出して 2 で終わる", (_, args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(2);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining("usage: node <skills>/working-rules/scripts/open-issue.ts"),
  );
});
