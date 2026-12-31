import { expect, it } from "vitest";
import { closedIssues } from "./closed-issues.ts";

it.each([
  ["Closes #7", [7]],
  ["fixed: #7", [7]],
  ["**Resolves** #7", [7]],
  ["_Fixes_ #7", [7]],
  ["resolved GH-7", [7]],
  ["Resolve owner/repo#7", [7]],
  ["Closed https://github.com/owner/repo/issues/7", [7]],
  ["Close #7 when both are merged", [7]],
  // GitHub が閉じるのは、閉じる言葉のすぐ後のものだけ
  ["Closes #7, #8", [7]],
  ["Closes #12\n\nfixes #7, closes #12", [7, 12]],
  ["Part of #7", []],
  ["Prefix #7", []],
  ["Fixes 3 bugs", []],
  ["Closes the menu (#7)", []],
])("%j が閉じるのは %j", (text, issues) => {
  expect(closedIssues([text])).toEqual(issues);
});

it("どの文からも拾う", () => {
  expect(closedIssues(["Fix #8", "", "Closes #7"])).toEqual([7, 8]);
});
