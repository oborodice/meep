import { describe, expect, it } from "vitest";
import { baseBranch } from "./base.ts";
import { fakeShell } from "../../../../scripts/test/fake-shell.ts";

const BRANCH = "git branch --show-current";
// フォークからの PR は gh の中で除くので、頼み方の終わりまで書く
const OWN_BASE =
  "gh pr list --head fix --state open --json baseRefName,isCrossRepository " +
  "--jq map(select(.isCrossRepository | not)) | .[0].baseRefName // empty";
const UPSTREAM = "git for-each-ref --format=%(upstream:lstrip=3) refs/heads/fix";
const START_STATE = "gh pr list --head first --state all --json state";

const base = (outputs: Record<string, string>) =>
  baseBranch(fakeShell([], { [BRANCH]: "fix", ...outputs }));

describe("baseBranch", () => {
  it("開いた PR があれば、作り始めのブランチによらず、その PR の base", () => {
    expect(base({ [OWN_BASE]: "second", [UPSTREAM]: "first", [START_STATE]: "OPEN" })).toBe(
      "second",
    );
  });

  it("PR がまだなければ、作り始めのブランチの PR が開いている間は、そのブランチ", () => {
    expect(base({ [UPSTREAM]: "first", [START_STATE]: "OPEN" })).toBe("first");
  });

  it("PR がまだなく、作り始めのブランチがもうマージされていれば、main", () => {
    expect(base({ [UPSTREAM]: "first", [START_STATE]: "MERGED" })).toBe("main");
  });

  it.each([
    ["マージせずに閉じられた", "CLOSED"],
    ["見つからない", ""],
  ])("作り始めのブランチの PR が%sなら、main に向ける道を添えて止める", (_, state) => {
    expect(() => base({ [UPSTREAM]: "first", [START_STATE]: state })).toThrow(
      "git branch --set-upstream-to origin/main",
    );
  });

  it.each([
    ["main から作り始めた", "main"],
    ["自分の origin のブランチだけを覚えている", "fix"],
    ["何も覚えていない", ""],
  ])("PR がなく、%sブランチなら、main", (_, upstream) => {
    expect(base({ [UPSTREAM]: upstream })).toBe("main");
  });

  it("ブランチを取り出していなければ(rebase の途中)、何も調べずに止める", () => {
    const shell = fakeShell([]);
    expect(() => baseBranch(shell)).toThrow("finish the rebase");
    expect(shell.ran).toEqual([BRANCH]);
  });
});
