import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./action-pins.ts";

const GREP =
  "git grep --no-color -n uses: -- .github/*.yml .github/*.yaml *action.yml *action.yaml";
const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);
const TAG = "gh api repos/o/act/commits/refs/tags/v1.2.0";
const RELEASE = "gh api repos/o/act/releases/latest";
const REPO = "gh api repos/o/act";
const CI = ".github/workflows/ci.yml";

// lines は、ワークフローの中の行。o/act の版 v1.2.0 は、SHA のコミットにある
function shellFor(lines: string[], { fails = [] as string[], archived = false } = {}) {
  return fakeShell(fails, {
    [GREP]: lines.map((line, i) => `${CI}:${i + 1}:${line}`).join("\n"),
    [TAG]: JSON.stringify({ sha: SHA }),
    [RELEASE]: JSON.stringify({ tag_name: "v1.3.0", published_at: "2026-05-06T00:00:00Z" }),
    [REPO]: JSON.stringify({ pushed_at: "2026-06-07T00:00:00Z", archived }),
  });
}

let printed: string[];
beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("固定したコミットが、横に書いた版のものなら、そう出し、手入れの目安を並べて 0 で終わる", () => {
  expect(main([], shellFor([`      - uses: o/act@${SHA} # v1.2.0`]))).toBe(0);
  expect(printed).toEqual([
    `o/act@${SHA} # v1.2.0`,
    `  used in: ${CI}:1`,
    "  pin: the tag v1.2.0 is this commit",
    "  latest release: v1.3.0, 2026-05-06",
    "  last push: 2026-06-07",
  ]);
});

it("ワークフローが1つも Action を使わなければ、そう言って 0 で終わる", () => {
  expect(main([], fakeShell([GREP]))).toBe(0);
  expect(printed).toEqual(["No workflow here uses an Action"]);
});

it("同じ Action は1つにまとめ、使う所を全部出す", () => {
  const line = `uses: o/act@${SHA} # v1.2.0`;
  expect(main([], shellFor([line, `  - ${line}`]))).toBe(0);
  expect(printed.filter((text) => text.startsWith("o/act"))).toHaveLength(1);
  expect(printed).toContain(`  used in: ${CI}:1, ${CI}:2`);
});

it("横に書いた版は、v がなくても、後ろに言葉が続いても、版だけをタグとして調べる", () => {
  const shell = shellFor([`uses: o/act@${SHA} # 1.2.0 (old)`]);
  main([], shell);
  expect(shell.ran).toContain("gh api repos/o/act/commits/refs/tags/1.2.0");
});

it("リポジトリの中のフォルダにある Action は、そのリポジトリの版と比べる", () => {
  expect(main([], shellFor([`uses: "o/act/sub/dir@${SHA}" # v1.2.0`]))).toBe(0);
  expect(printed).toContain("  pin: the tag v1.2.0 is this commit");
});

it.each([
  ["版が別のコミットを指す", `o/act@${OTHER} # v1.2.0`, `the tag v1.2.0 is another commit, ${SHA}`],
  ["コミットで固定していない", "o/act@v1.2.0", "not a full commit SHA"],
  ["短いコミットで固定した", "o/act@aaaaaaa # v1.2.0", "not a full commit SHA"],
  ["横に何も書いていない", `o/act@${SHA}`, "the comment names no version"],
  ["横に書いたのが版ではない", `o/act@${SHA} # latest`, "the comment names no version"],
])("%sときは、そう出して 1 で終わる", (_, action, text) => {
  expect(main([], shellFor([`uses: ${action}`]))).toBe(1);
  expect(printed).toContain(`  pin: ${text}`);
});

it.each([
  ["pin: the tag v1.2.0", TAG],
  ["latest release:", RELEASE],
  ["last push:", REPO],
])("「%s」が分からなければ、読めないと出し、続きを読んで 1 で終わる", (name, command) => {
  const shell = shellFor([`uses: o/act@${SHA} # v1.2.0`], { fails: [command] });
  expect(main([], shell)).toBe(1);
  expect(printed).toContain(`  ${name} can't be read (failed: ${command})`);
  expect(printed).toHaveLength(5);
});

it("もう手入れされない(archived)リポジトリなら、そう出す", () => {
  main([], shellFor([`uses: o/act@${SHA} # v1.2.0`], { archived: true }));
  expect(printed).toContain("  last push: 2026-06-07, archived");
});

it("このリポジトリの中の Action は、調べずに、そう出す", () => {
  const shell = shellFor(["uses: ./.github/actions/setup"]);
  expect(main([], shell)).toBe(0);
  expect(printed).toContain("  part of this repository");
  expect(shell.ran).toEqual([GREP]);
});

it("GitHub の Action でないものは、見ていないと出して 1 で終わる", () => {
  expect(main([], shellFor(["uses: docker://alpine:3"]))).toBe(1);
  expect(printed).toContain("  not an Action on GitHub: check it by hand");
});

it("読み取れない行は、そのまま出して 1 で終わる。コメントにした行は飛ばす", () => {
  const odd = `- { uses: o/act@${SHA} }`;
  expect(main([], shellFor(["# - uses: o/old@v1", odd]))).toBe(1);
  expect(printed).toEqual([`not understood: ${CI}:2:${odd}`]);
});

it("使う所を探せなければ、理由を出して 1 で終わる", () => {
  const output = "fatal: not a git repository\n";
  const attempt = () => ({ succeeded: false, output, stopped: false });
  expect(main([], { ...fakeShell([]), attempt })).toBe(1);
  expect(console.error).toHaveBeenCalledWith("fatal: not a git repository");
});

it.each([[["ci.yml"]], [["--all"]]])(
  "引数が %j なら、何も読まずに、使い方を出して終わる",
  (args) => {
    const shell = fakeShell([]);
    expect(main(args, shell)).toBe(WRONG_ARGS);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
  },
);
