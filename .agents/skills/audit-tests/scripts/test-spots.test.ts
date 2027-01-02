import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { commandOf } from "../../working-rules/scripts/project.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./test-spots.ts";

const settings = () => ({ guardSwitches: ["allowFocusLoss"] });
const LINT = commandOf("oxlint");
const FOUND = "src/a.test.ts:3:1: Test has no assertions [Error/vitest(expect-expect)]";

// src/a.test.ts の中身を渡し、見出しごとの行を返す
function spotsIn(text: string, lint = ""): Record<string, string[]> {
  const files: Record<string, string> = {
    "src/a.test.ts": text,
    "src/test/tool.ts": 'vi.mock("../store.svelte");',
    // テストでないコードの行は、出さない
    "src/store.svelte.ts": "setTimeout(save, 100);",
  };
  const shell = fakeShell([], { "git ls-files": Object.keys(files).join("\n"), [LINT]: lint });
  expect(main([], shell, (path) => files[path] ?? "", settings)).toBe(0);
  const spots: Record<string, string[]> = {};
  let title = "";
  for (const line of vi.mocked(console.log).mock.calls.flat().map(String)) {
    if (line.startsWith("  ")) spots[title]?.push(line.trim());
    else if (line) {
      title = line.replace(/: \d+$/, "");
      spots[title] = [];
    }
  }
  return spots;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it.each([
  ["Waits for a fixed time", "await new Promise((done) => setTimeout(done, 100));"],
  ["Waits for a fixed time", "await tab.waitForTimeout(100);"],
  ["Checks that pass for many values", "expect(memo).toBeDefined();"],
  ["Checks that pass for many values", "expect(memo).toBeTruthy();"],
  ["Checks that pass for many values", "expect(memo).toBeFalsy();"],
  ["Checks that pass for many values", "expect(save).toHaveBeenCalled();"],
  ["Checks that pass for many values", "expect(save).toThrow();"],
  ["Checks that pass for many values", "expect(save).toHaveBeenCalledWith(expect.anything());"],
  ["Checks that pass for many values", "expect(save).toHaveBeenCalledWith(expect.any(Number));"],
  ["Counts calls", "expect(load).toHaveBeenCalledTimes(2);"],
  ["Counts calls", "expect(load.mock.calls.length).toBe(2);"],
  ["Reads class names or styles", 'expect(button.classList).toContain("btn");'],
  ["Reads class names or styles", 'expect(button.className).toBe("btn");'],
  ["Reads class names or styles", 'expect(button).toHaveClass("btn");'],
  ["Reads class names or styles", 'expect(input.style.height).toBe("2px");'],
  ["Switches a guard off", "allowFocusLoss();"],
  ["Switches a guard off", "// @ts-expect-error 型にない値"],
  ["Switches a guard off", "// oxlint-disable-next-line no-console"],
  ["Switches a guard off", 'vi.spyOn(console, "warn").mockImplementation(() => {});'],
])("「%s」に、場所と行を出す: %s", (title, line) => {
  expect(spotsIn(`\n  ${line}`)[title]).toEqual([`src/a.test.ts:2: ${line}`]);
});

it("何も呼ばれないことの確かめと、コメントは出さない", () => {
  const spots = spotsIn("expect(load).not.toHaveBeenCalled();\n// setTimeout(done, 100)");
  expect(spots["Checks that pass for many values"]).toEqual([]);
  expect(spots["Waits for a fixed time"]).toEqual([]);
});

it("Oxlint が見つけた行だけを、その出力から選ぶ", () => {
  const spots = spotsIn("", `${FOUND}\n\n1 problem`);
  expect(spots["Reported by Oxlint's rules for tests"]).toEqual([FOUND]);
});

it.each([
  ["リンクの下の同じファイル", FOUND.replace("src/", ".claude/skills/audit/")],
  [
    "expect の2つ目の引数",
    "src/a.test.ts:3:1: Expect takes at most 1 argument  [Error/vitest(valid-expect)]",
  ],
])("Oxlint が見つけたもののうち、%sは出さない", (_, line) => {
  const spots = spotsIn("", `${FOUND}\n${line}`);
  expect(spots["Reported by Oxlint's rules for tests"]).toEqual([FOUND]);
});

it("差し替えたモジュールを、書き方が違っても1つにまとめ、使うファイルと並べる", () => {
  const spots = spotsIn('vi.mock("node:fs", { spy: true });\nvi.mock(import("./store.svelte"));');
  expect(spots["Modules replaced with vi.mock"]).toEqual([
    "src/store.svelte.ts: src/a.test.ts, src/test/tool.ts",
    "node:fs: src/a.test.ts",
  ]);
});

const LIST = { "git ls-files": "src/a.test.ts" };
const lintWith = (output: string) => {
  const shell = fakeShell([], { ...LIST, [LINT]: output });
  return main(
    [],
    { ...shell, attempt: () => ({ succeeded: false, output, stopped: false }) },
    () => "",
    settings,
  );
};

it("Oxlint は、見つけると失敗で終わるが、続ける", () => {
  expect(lintWith(FOUND)).toBe(0);
});

it("Oxlint が動かなければ、何もなかったことにせず、その出力を出し、残りは出して 1 で終わる", () => {
  expect(lintWith("could not find oxlint")).toBe(1);
  expect(console.error).toHaveBeenCalledWith(
    "Left out: what Oxlint's rules for tests report, such as tests without a check (could not find oxlint)",
  );
  expect(console.log).toHaveBeenCalledWith("Counts calls: 0");
});

it("引数があれば、使い方を出す", () => {
  const shell = fakeShell([]);
  expect(main(["src"], shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
