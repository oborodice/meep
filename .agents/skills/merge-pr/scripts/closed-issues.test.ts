import { describe, expect, it } from "vitest";
import { closedIssues } from "./closed-issues.ts";

const HERE = "owner/repo";

describe("closedIssues", () => {
  it.each([
    "close",
    "closes",
    "closed",
    "fix",
    "fixes",
    "fixed",
    "resolve",
    "resolves",
    "resolved",
  ])("%s の後の issue を拾う", (word) => {
    expect(closedIssues([`${word} #12`], HERE)).toEqual(["#12"]);
  });

  it.each([
    "Closes: #12",
    "CLOSES #12",
    "**Closes** #12",
    "Closes [#12](https://example.com)",
    "Closes GH-12",
    "Closes owner/repo#12",
    "Closes Owner/Repo#12",
    "Closes https://github.com/owner/repo/issues/12",
    "Close #12 when both are merged",
  ])("このリポジトリの issue なら、どの書き方でも番号で返す: %s", (text) => {
    expect(closedIssues([text], HERE)).toEqual(["#12"]);
  });

  it.each(["Closes other/repo#12", "Closes https://github.com/other/repo/issues/12"])(
    "ほかのリポジトリの issue は、リポジトリの名前を付けて返す: %s",
    (text) => {
      expect(closedIssues([text], HERE)).toEqual(["other/repo#12"]);
    },
  );

  it.each(["Part of #12", "See #12", "Closes the gap in #12", "It encloses #12", "Fixes 12 tests"])(
    "閉じないものは拾わない: %s",
    (text) => {
      expect(closedIssues([text], HERE)).toEqual([]);
    },
  );

  it("どの文からも、どの行からも拾い、同じ issue は1度だけ返す", () => {
    expect(closedIssues(["Closes #1\n\nFixes #2", "Resolves #3", "closes #1"], HERE)).toEqual([
      "#1",
      "#2",
      "#3",
    ]);
  });
});
