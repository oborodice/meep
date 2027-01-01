import { describe, expect, it } from "vitest";
import { sendToGitHub } from "./github-send.ts";
import { fakeShell } from "./test/fake-shell.ts";

const COMMAND = "gh api repos/{owner}/{repo}/pulls -f title=題 --jq .html_url";
const URL = "https://github.com/owner/repo/pull/42";

describe("sendToGitHub", () => {
  it("渡した値を送り、書き込んだものの場所を返す", () => {
    const shell = fakeShell([], { [COMMAND]: `${URL}\n` });
    expect(sendToGitHub(shell, "pulls", ["-f", "title=題"])).toBe(URL);
    expect(shell.ran).toEqual([COMMAND]);
  });

  it("断られれば、送り先と、GitHub が書いたわけを載せて投げる", () => {
    const shell = fakeShell([COMMAND], { [COMMAND]: '{"errors":[{"field":"base"}]}' });
    expect(() => sendToGitHub(shell, "pulls", ["-f", "title=題"])).toThrow(
      `didn't take what was sent to pulls:\n{"errors":[{"field":"base"}]}`,
    );
  });
});
