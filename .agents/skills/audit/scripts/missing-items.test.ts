import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { main } from "./missing-items.ts";

const CRITERIA = `# Security

Read \`worker/\`.

## Signing in

- **6.1.1, 6.3.1**: Guessing is slowed.
- **6.1.10**: Another.

## Tokens

- **M1** (Top 10): What a token can do.
`;
const CRITERIA_FILE = fileURLToPath(new URL("../../criteria/security.md", import.meta.url));
const REPORT = `# Report

### Something is wrong

- Item: 6.1.10

## Items

- **6.1.1, 6.3.1**: holds.

### More

- M1: finding 1.

## Unproven

- **6.1.10**: maybe.
`;

const files =
  (report: string, criteria = CRITERIA) =>
  (path: string) => {
    if (path === CRITERIA_FILE) return criteria;
    if (path === "report.md") return report;
    throw Object.assign(new Error(`no ${path}`), { code: "ENOENT" });
  };
const run = (...texts: Parameters<typeof files>) =>
  main(["security", "report.md"], files(...texts));

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("「Items」の下に行のない項目を出し、1 で終わる。ほかの見出しの下の行は数えない", () => {
  expect(run(REPORT)).toBe(1);
  expect(console.log).toHaveBeenCalledWith("1 of 4 items have no line: 6.1.10");
});

it("分けてある観点では、下のフォルダのファイルの項目も数える", () => {
  const readFile = (path: string) =>
    path.endsWith(join("project", "criteria", "security.md"))
      ? "## Tokens\n\n- **M1**: ours\n- **M2**: ours"
      : files(REPORT)(path);
  expect(main(["security", "report.md"], readFile)).toBe(1);
  expect(console.log).toHaveBeenCalledWith("2 of 5 items have no line: 6.1.10, M2");
});

it("「Items」が最後の見出しでも、終わりの行まで読み、全部に行があれば 0 で終わる", () => {
  const report =
    "## Items\n\n- **6.1.1, 6.3.1, 6.1.10**: the changes don't touch them.\n- **M1**: ok";
  expect(run(report)).toBe(0);
  expect(console.log).toHaveBeenCalledWith("All 4 items have a line.");
});

it.each([
  ["報告に「Items」の見出しがなければ", "# Report\n\n- **M1**: ok", CRITERIA, '"## Items"'],
  ["基準に番号のない項目があれば", REPORT, "## A\n\n- No number.", "- No number."],
])("%s、理由を出して 1 で終わる", (_, report, criteria, reason) => {
  expect(run(report, criteria)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining(reason));
  expect(console.log).not.toHaveBeenCalled();
});

it.each([[[]], [["security"]], [["security", "a.md", "b.md"]]])(
  "引数が %j なら、使い方を出して終わる",
  (args) => {
    const read = vi.fn(() => "");
    expect(main(args, read)).toBe(WRONG_ARGS);
    expect(read).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
  },
);
