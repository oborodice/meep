import { expect, it } from "vitest";
import { defaultBranch } from "./default-branch.ts";
import { fakeShell } from "./test/fake-shell.ts";

const ASKED = "git ls-remote --symref origin HEAD";
const LOCAL = "git symbolic-ref refs/remotes/origin/HEAD";

it("clone が前の名前を覚えていても、origin の今の名前を返し、2度目からは聞かない", () => {
  const shell = fakeShell([], {
    [ASKED]: "ref: refs/heads/team/trunk\tHEAD\n0123abc\tHEAD\n",
    [LOCAL]: "refs/remotes/origin/master",
  });
  expect([defaultBranch(shell), defaultBranch(shell)]).toEqual(["team/trunk", "team/trunk"]);
  expect(shell.ran).toEqual([ASKED]);
});

it("origin に聞けなければ、clone が覚えている名前を返す", () => {
  const shell = fakeShell([ASKED], {
    [ASKED]: "fatal: Could not read from remote repository.",
    [LOCAL]: "refs/remotes/origin/master\n",
  });
  expect(defaultBranch(shell)).toBe("master");
});

it("origin もなければ、main とする", () => {
  const shell = fakeShell([ASKED, LOCAL], {
    [ASKED]: "fatal: 'origin' does not appear to be a git repository",
    [LOCAL]: "fatal: ref refs/remotes/origin/HEAD is not a symbolic ref",
  });
  expect(defaultBranch(shell)).toBe("main");
});

it("聞く間に止められれば(Ctrl-C)、先へ進まずに止める", () => {
  const attempt = () => ({ succeeded: false, output: "", stopped: true });
  expect(() => defaultBranch({ ...fakeShell([]), attempt })).toThrow("stopped while asking");
});
