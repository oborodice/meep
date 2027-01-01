import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./releases.ts";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const TAGS = "git tag --list v* --sort v:refname";
const RELEASES = "gh api repos/{owner}/{repo}/releases?per_page=100";
const release = {
  tag_name: "v0.1.0",
  draft: false,
  prerelease: false,
  published_at: "2026-12-21T01:02:03Z",
  body: "<!-- Generated -->\r\n## What's Changed\r\n* A by @x\r\n\r\nReset your data first.\n\n**Full Changelog**: https://x",
};

// v0.1.0 と今のコミットの、読むファイルの中身
const outputs = {
  [TAGS]: "v0.1.0",
  [RELEASES]: JSON.stringify([release]),
  "git show v0.1.0:package.json":
    '{\n  "version": "0.1.0",\n  "devDependencies": {\n    "cf": "1.0.0"\n  }\n}',
  "git show HEAD:package.json":
    '{\n  "version": "0.1.0",\n  "devDependencies": {\n    "cf": "1.2.0"\n  }\n}',
  "git show v0.1.0:.dev.vars.example": "PASSPHRASE='a'",
  "git show HEAD:.dev.vars.example": "PASSPHRASE='a'\nAPI_TOKEN='b'",
};

const printed = () => vi.mocked(console.log).mock.calls.map(([line]) => String(line));

it("最初の版は全部を、その後は前の版と違うものだけを出す", () => {
  expect(main([], fakeShell([], outputs))).toBe(0);
  const lines = printed();
  const last = lines.indexOf("The last commit");
  expect(lines.slice(0, last)).toEqual(
    expect.arrayContaining(["  version in package.json: 0.1.0", "  secrets: PASSPHRASE"]),
  );
  expect(lines.slice(last + 1)).toEqual([
    "  cf: 1.0.0 -> 1.2.0",
    "  secrets: PASSPHRASE -> PASSPHRASE, API_TOKEN",
  ]);
});

it("読むはずの値が見つからなければ、そう出す(書き方が変わったのを、同じと取り違えない)", () => {
  main([], fakeShell([], outputs));
  expect(printed()).toContain("  Node.js: NOT FOUND");
});

it("公開のされ方と、リリースノートに人が書いた行を出す", () => {
  main([], fakeShell([], outputs));
  expect(printed()).toContain(
    "  GitHub: published 2026-12-21; written by hand in its notes: Reset your data first.",
  );
});

it.each([
  ["リリースがない", [], "no release on GitHub"],
  [
    "試しの版",
    [{ ...release, prerelease: true, body: null }],
    "published as a prerelease 2026-12-21; written by hand in its notes: nothing",
  ],
  ["下書きのまま", [{ ...release, draft: true }], "a draft on GitHub"],
])("%sなら、そう出す", (_, releases, text) => {
  main([], fakeShell([], { ...outputs, [RELEASES]: JSON.stringify(releases) }));
  expect(printed()).toContain(`  GitHub: ${text}`);
});

it("タグが main になければ、そう出す", () => {
  main([], fakeShell(["git merge-base --is-ancestor v0.1.0 origin/main"], outputs));
  expect(printed()).toContain("  on main: NO");
});

it("GitHub を読めなくても、理由(エラーの最後の行)を添えて残りを出す", () => {
  const shell = fakeShell([], outputs);
  const read: typeof shell.read = (command, args) => {
    if (command === "gh") throw new Error("Command failed: gh api\ngh: not signed in\n");
    return shell.read(command, args);
  };
  expect(main([], { ...shell, read })).toBe(0);
  expect(printed()).toEqual(
    expect.arrayContaining([
      "  GitHub: can't be read: gh: not signed in",
      "  version in package.json: 0.1.0",
    ]),
  );
});

it("タグがなければ、取り方を出して 1 で終わる", () => {
  expect(main([], fakeShell([]))).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("git fetch --tags"));
});

it("引数があれば、何もせずに使い方を出す", () => {
  const shell = fakeShell([], outputs);
  expect(main(["v0.1.0"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
});
