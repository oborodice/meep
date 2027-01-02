import { describe, expect, it } from "vitest";
import { baseBranch } from "./base.ts";
import { TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";

const BRANCH = "git branch --show-current";
// ブランチの名前で選ぶことと、フォークからの PR を除くことは gh の中でするので、頼み方の終わりまで書く
const FROM_HERE = ".head.repo.id == .base.repo.id";
const pulls = (state: "open" | "all", head: string, from = FROM_HERE) =>
  `gh api repos/{owner}/{repo}/pulls?state=${state}&per_page=100 --paginate ` +
  `--jq .[] | select(.head.ref == "${head}" and ${from}) ` +
  "| {number, base: .base.ref, state, merged_at, labels: [.labels[].name]}";
const OWN = pulls("open", "fix");
const START = pulls("all", "first");
const pullRequest = (state: string, merged_at: string | null = null, base = "main") =>
  JSON.stringify({ number: 42, base, state, merged_at, labels: [] });
const OPEN = pullRequest("open");
const MERGED = pullRequest("closed", "2026-12-26T00:00:00Z");
const UPSTREAM = "git for-each-ref --format=%(upstream:lstrip=3) refs/heads/fix";

const base = (outputs: Record<string, string>) =>
  baseBranch(fakeShell([], { [BRANCH]: "fix", ...outputs }));

describe("baseBranch", () => {
  it("開いた PR があれば、作り始めのブランチによらず、その PR の base", () => {
    const own = pullRequest("open", null, "second");
    expect(base({ [OWN]: own, [UPSTREAM]: "first", [START]: OPEN })).toBe("second");
  });

  it("ブランチの名前に引用符があっても、その名前で探す", () => {
    const shell = fakeShell([], { [BRANCH]: 'a"b', [pulls("open", 'a\\"b')]: OPEN });
    expect(baseBranch(shell)).toBe("main");
    expect(shell.ran.at(-1)).toBe(pulls("open", 'a\\"b'));
  });

  it("PR がまだなければ、作り始めのブランチの PR が開いている間は、そのブランチ", () => {
    expect(base({ [UPSTREAM]: "first", [START]: OPEN })).toBe("first");
  });

  it("既定のブランチが main でなくても、そこから作り始めたブランチは、そのブランチへ", () => {
    expect(
      base({
        ...TRUNK,
        [UPSTREAM]: "trunk",
      }),
    ).toBe("trunk");
  });

  it("作り始めのブランチがもうマージされていれば、名前によらず、既定のブランチ", () => {
    expect(base({ ...TRUNK, [UPSTREAM]: "first", [START]: MERGED })).toBe("trunk");
    expect(() => base({ ...TRUNK, [UPSTREAM]: "first", [START]: "" })).toThrow(
      "git branch --set-upstream-to origin/trunk",
    );
  });

  it("PR がまだなく、作り始めのブランチがもうマージされていれば、main", () => {
    expect(base({ [UPSTREAM]: "first", [START]: MERGED })).toBe("main");
  });

  it("作り始めのブランチの PR がいくつもあれば、いちばん新しいもので決める", () => {
    expect(base({ [UPSTREAM]: "first", [START]: `${OPEN}\n${MERGED}` })).toBe("first");
    expect(base({ [UPSTREAM]: "first", [START]: `${MERGED}\n${OPEN}` })).toBe("main");
  });

  it.each([
    ["マージせずに閉じられた", pullRequest("closed")],
    ["見つからない", ""],
  ])("作り始めのブランチの PR が%sなら、main に向ける道を添えて止める", (_, listed) => {
    expect(() => base({ [UPSTREAM]: "first", [START]: listed })).toThrow(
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

  describe("フォークから PR を出す人の clone", () => {
    const REMOTES = "git remote -v";
    const FORK = "fork\thttps://github.com/Someone/meep.git (push)";

    it("そのフォークからの PR の base", () => {
      const from = '(.head.repo.full_name // "" | ascii_downcase) == "someone/meep"';
      const own = pullRequest("open", null, "second");
      expect(base({ [REMOTES]: FORK, [pulls("open", "fix", from)]: own })).toBe("second");
    });

    it("作り始めのブランチの PR は、このリポジトリのブランチからのものを見る", () => {
      expect(base({ [REMOTES]: FORK, [UPSTREAM]: "first", [START]: OPEN })).toBe("first");
    });
  });

  it("ブランチを取り出していなければ(rebase の途中)、何も調べずに止める", () => {
    const shell = fakeShell([]);
    expect(() => baseBranch(shell)).toThrow("finish the rebase");
    expect(shell.ran).toEqual([BRANCH]);
  });
});
