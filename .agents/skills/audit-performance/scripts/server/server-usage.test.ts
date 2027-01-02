import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../../working-rules/scripts/args.ts";
import { commandOf } from "../../../working-rules/scripts/project.ts";
import type { Shell } from "../../../working-rules/scripts/shell.ts";
import { fakeShell } from "../../../working-rules/scripts/test/fake-shell.ts";
import { fakeApp, FEW, MANY } from "../test/app.ts";
import { main as run, RESULT, TIMEOUT_MS, type Counted } from "./server-usage.ts";

const app = fakeApp();
const main = (args: string[], shell: Shell) => run(args, shell, async () => app);
const TEST = app.usageTest.path;
const RUN = `${commandOf("vitest")} run --project=in-workerd --testTimeout=${TIMEOUT_MS} --reporter=default ${TEST}`;

const counted = (entries: number, rowsRead: number, uncounted: string[] = []): Counted => ({
  name: "pull",
  entries,
  bytes: 1234,
  queries: 2,
  statements: 3,
  rowsRead,
  rowsWritten: 0,
  uncounted,
  r2: entries === MANY ? { head: 2, put: 1 } : {},
});
const output = (all: Counted[]) => `noise\n\u001B[39m${RESULT}${JSON.stringify(all)}\nnoise`;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(TEST, { force: true }));

it("メモが少ないときと多いときの数を、1行に並べて出す", async () => {
  const all = [counted(FEW, 5), counted(MANY, 900)];
  expect(await main([], fakeShell([], { [RUN]: output(all) }))).toBe(0);
  const [, row] = String(vi.mocked(console.log).mock.lastCall![0]).split("\n");
  expect(row!.split(/ {2,}/)).toEqual([
    "pull",
    "2",
    "3",
    "5 -> 900",
    "0",
    "- -> head 2, put 1",
    "1.2",
  ]);
});

it("行の数が分からなかった文は、1度だけ知らせる", async () => {
  const all = [counted(FEW, 5, ["SELECT 1"]), counted(MANY, 5, ["SELECT 1"])];
  await main([], fakeShell([], { [RUN]: output(all) }));
  const text = String(vi.mocked(console.log).mock.lastCall![0]);
  expect(text.match(/Rows not counted: SELECT 1/g)).toHaveLength(1);
});

it("動かしている間だけ、worker/ に数える道具を、プロジェクトのファイルに渡すテストを置く", async () => {
  const shell = fakeShell([], {});
  let text = "";
  const attempt = shell.attempt;
  shell.attempt = (...args) => {
    text = readFileSync(TEST, "utf8");
    return { ...attempt(...args), output: output([counted(FEW, 1), counted(MANY, 1)]) };
  };
  await main([], shell);
  const [, usage, counts] = [...text.matchAll(/\bfrom (".+");/g)].map(([, path]) =>
    JSON.parse(path!),
  );
  expect(existsSync(`worker/${usage}`)).toBe(true);
  expect(counts).toBe("./counts.worker.ts");
  expect(text).toContain("await measure(countUsage)");
  expect(existsSync(TEST)).toBe(false);
});

it("テストが落ちたら、その出力を出して1で終わり、置いたテストを消す", async () => {
  expect(await main([], fakeShell([RUN], { [RUN]: "why it failed" }))).toBe(1);
  expect(vi.mocked(console.error).mock.calls.join()).toContain("why it failed");
  expect(existsSync(TEST)).toBe(false);
});

it("数えた行を出した後で落ちても、成功にしない", async () => {
  const all = [counted(FEW, 5), counted(MANY, 900)];
  expect(await main([], fakeShell([RUN], { [RUN]: output(all) }))).toBe(1);
});

it("数えた行がなければ、テストが通っていても成功にしない", async () => {
  expect(await main([], fakeShell([], { [RUN]: "no test ran" }))).toBe(1);
  expect(vi.mocked(console.error).mock.calls.join()).toContain("no test ran");
});

it("ほかの回のテストが置いてあれば、上書きも消しもせずに止まる", async () => {
  writeFileSync(TEST, "other");
  const shell = fakeShell([]);
  expect(await main([], shell)).toBe(1);
  expect(shell.ran).toEqual([]);
  expect(readFileSync(TEST, "utf8")).toBe("other");
});

it("余計な引数を渡すと、使い方を出して止まる", async () => {
  expect(await main(["x"], fakeShell([]))).toBe(WRONG_ARGS);
  expect(await main(["--help"], fakeShell([]))).toBe(0);
});
