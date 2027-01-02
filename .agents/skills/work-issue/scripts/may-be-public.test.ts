import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { checkMayBePublic, recordMayBePublic } from "./may-be-public.ts";

const PRIVATE = "holds the fix of a severe security flaw";
const UNKNOWN = "isn't recorded here";
const ON_ORIGIN = "git show-ref -q --verify refs/remotes/origin/fix";

// 印がどう付いていくかは git が決めるので、その場かぎりのリポジトリで本物の git を動かす。GitHub には、開いた PR がない
function repository() {
  const top = mkdtempSync(join(tmpdir(), "may-be-public-"));
  onTestFinished(() => rmSync(top, { recursive: true, force: true }));
  const inFolder = (folder: string): Shell => ({
    ...realShell,
    read: (command, args) => (command === "gh" ? "" : realShell.read(command, args, folder)),
    attempt: (command, args) => realShell.attempt(command, args, folder),
    succeeds: (command, args) => realShell.attempt(command, args, folder).succeeded,
  });
  const shell = inFolder(top);
  const git = (...args: string[]) => shell.read("git", args);
  const author = [
    "-c",
    "user.name=a",
    "-c",
    "user.email=a@example.com",
    "-c",
    "commit.gpgsign=false",
  ];
  git("init", "-q", "-b", "main");
  git(...author, "commit", "-q", "--no-verify", "--allow-empty", "-m", "a");
  return { top, inFolder, git, check: () => checkMayBePublic(shell), shell };
}

describe("印を付けたブランチ", () => {
  it("出してよい印なら通し、出してはいけない印なら、そう言って止める", () => {
    const { top, git, check, shell } = repository();
    git("checkout", "-q", "-b", "fix");
    recordMayBePublic(shell, top, "fix", true);
    expect(check).not.toThrow();
    recordMayBePublic(shell, top, "fix", false);
    expect(check).toThrow(PRIVATE);
  });

  it("出してはいけない印は、名前を変えても残る", () => {
    const { top, git, check, shell } = repository();
    git("checkout", "-q", "-b", "fix");
    recordMayBePublic(shell, top, "fix", false);
    git("branch", "-m", "renamed");
    expect(check).toThrow(PRIVATE);
  });

  // 名前を重ねると印は2つ並び、その順は、付けた順になる
  it.each([
    ["先", ["fix", "open"]],
    ["後", ["open", "fix"]],
  ])(
    "出してはいけない印は、出してよいブランチの名前に重ねても残る(%sに付けたとき)",
    (_, branches) => {
      const { top, git, check, shell } = repository();
      git("branch", "open");
      git("checkout", "-q", "-b", "fix");
      for (const branch of branches) recordMayBePublic(shell, top, branch, branch === "open");
      git("branch", "-M", "open");
      expect(check).toThrow(PRIVATE);
    },
  );

  it("出してはいけない印は、同じ clone の、ほかの worktree からも見える", () => {
    const { top, inFolder, git, shell } = repository();
    git("branch", "fix");
    recordMayBePublic(shell, top, "fix", false);
    const other = join(top, "other");
    git("worktree", "add", "-q", other, "fix");
    expect(() => checkMayBePublic(inFolder(other))).toThrow(PRIVATE);
  });
});

describe("印のないブランチ", () => {
  it("出してはいけないブランチから作ったものは、分からないとして止める", () => {
    const { top, git, check, shell } = repository();
    git("checkout", "-q", "-b", "fix");
    recordMayBePublic(shell, top, "fix", false);
    git("checkout", "-q", "-b", "again");
    expect(check).toThrow(UNKNOWN);
  });

  // 次の2つでは、clone の origin は top。fix を作るのが clone の前なら、もう origin にあることになる
  it("別の clone に移した、origin にないものは、分からないとして止める", () => {
    const { top, inFolder, git, shell } = repository();
    const clone = join(top, "clone");
    git("clone", "-q", top, clone);
    git("checkout", "-q", "-b", "fix");
    recordMayBePublic(shell, top, "fix", false);
    git("-C", clone, "fetch", "-q", top, "fix:fix");
    git("-C", clone, "checkout", "-q", "fix");
    expect(() => checkMayBePublic(inFolder(clone))).toThrow(UNKNOWN);
  });

  it("別の clone に取り出したものでも、origin にあれば、もう出ているので、通す", () => {
    const { top, inFolder, git } = repository();
    git("branch", "-q", "fix");
    const clone = join(top, "clone");
    git("clone", "-q", top, clone);
    git("-C", clone, "checkout", "-q", "fix");
    expect(() => checkMayBePublic(inFolder(clone))).not.toThrow();
  });

  it("既定のブランチは、origin にあっても、分からないとして止める", () => {
    const shell = fakeShell([], {
      "git branch --show-current": "trunk",
      ...TRUNK,
    });
    expect(() => checkMayBePublic(shell)).toThrow(UNKNOWN);
  });

  it("fork という remote にだけあるものは、それが非公開のフォークかもしれないので、分からないとして止める", () => {
    const { top, inFolder, git } = repository();
    git("checkout", "-q", "-b", "fix");
    const clone = join(top, "clone");
    git("clone", "-q", "-o", "fork", top, clone);
    expect(() => checkMayBePublic(inFolder(clone))).toThrow(UNKNOWN);
  });

  it("開いた PR があれば、もう出ているので、通す", () => {
    const shell = fakeShell([ON_ORIGIN], {
      "git branch --show-current": "fix",
      'gh api repos/{owner}/{repo}/pulls?state=open&per_page=100 --paginate --jq .[] | select(.head.ref == "fix"':
        '{"number":42}',
    });
    expect(() => checkMayBePublic(shell)).not.toThrow();
  });
});

it.each(["fatal: a", "true\nfatal: a"])(
  "印のほかの言葉が出れば(%j)、分からないとして止める",
  (output) => {
    const read = "git config --local --get-all branch.fix.mayBePublic";
    const shell = fakeShell([ON_ORIGIN], { "git branch --show-current": "fix", [read]: output });
    expect(() => checkMayBePublic(shell)).toThrow(UNKNOWN);
  },
);
