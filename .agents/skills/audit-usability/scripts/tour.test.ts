import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { main, type Tour } from "./tour.ts";

const project = {
  prepare: vi.fn<Tour["prepare"]>(),
  start: vi.fn<Tour["start"]>(),
  enter: vi.fn<Tour["enter"]>(),
  fill: vi.fn<Tour["fill"]>(),
  states: [{ name: "entries", show: async () => {} }],
};
const read = async () => project;

beforeEach(() => {
  for (const each of [project.prepare, project.start]) each.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it.each([
  ["何もない", []],
  ["フォルダがない", ["4473"]],
  ["ポートが数でない", ["x", "out"]],
  ["ポートが0番", ["0", "out"]],
  ["知らない状態", ["4473", "out", "entries", "nowhere"]],
])("%sなら、何も用意せずに、状態の名前を並べた使い方を出して止まる", async (_, args) => {
  expect(await main(args, read)).toBe(WRONG_ARGS);
  expect(project.prepare).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledWith(
    expect.stringMatching(/usage:.*goes\s+through all: entries$/s),
  );
});

it("用意に失敗したら(ポートが使えない等)、フォルダも作らず、サーバも出さずに、わけを出して失敗で終わる", async () => {
  project.prepare.mockRejectedValue(new Error("it is taken"));
  expect(await main(["4473", "no-such-folder"], read)).toBe(1);
  expect(project.prepare).toHaveBeenCalledWith(4473);
  expect(project.start).not.toHaveBeenCalled();
  expect(existsSync("no-such-folder")).toBe(false);
  expect(console.error).toHaveBeenCalledWith("it is taken");
});

it("--help は、プロジェクトのファイルの形も言う", async () => {
  expect(await main(["--help"], read)).toBe(0);
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining("It exports"));
});

it("プロジェクトのファイルがなければ、どの道のりに、どんな形で要るかを言って、失敗で終わる", async () => {
  const top = mkdtempSync(join(tmpdir(), "tour-test-"));
  onTestFinished(() => rmSync(top, { recursive: true }));
  vi.spyOn(process, "cwd").mockReturnValue(top);
  expect(await main(["4473", join(top, "out"), "entries"])).toBe(1);
  const said = String(vi.mocked(console.error).mock.lastCall![0]);
  expect(said).toMatch(/^The project lacks \.agents\/project\/audit-usability\/tour\.ts\./);
  for (const name of ["prepare(", "start(", "enter(", "fill(", "states"])
    expect(said).toContain(`\n  ${name}`);
  expect(readdirSync(top)).toEqual([]);
  // 引数が違っても、使い方と一緒に言う
  expect(await main([])).toBe(WRONG_ARGS);
  expect(vi.mocked(console.error).mock.lastCall![0]).toContain(said);
});
