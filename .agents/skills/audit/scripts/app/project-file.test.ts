import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { readProjectFile } from "./project-file.ts";

const read = (path: string) =>
  readProjectFile<{ start: string; stop: string }>(path, "Its form.", ["start", "stop"]);

beforeEach(() => {
  const top = mkdtempSync(join(tmpdir(), "project-file-"));
  onTestFinished(() => rmSync(top, { recursive: true }));
  vi.spyOn(process, "cwd").mockReturnValue(top);
  writeFileSync(join(top, "whole.mjs"), "export const start = 1, stop = 2;");
  writeFileSync(join(top, "half.mjs"), "export const start = 1;");
  writeFileSync(join(top, "broken.mjs"), 'throw new Error("no database");');
});

it("外に出しているものを返す", async () => {
  expect(await read("whole.mjs")).toMatchObject({ start: 1, stop: 2 });
});

it.each([
  ["ファイルがない", "gone.mjs", "The project lacks gone.mjs.\nIts form."],
  ["足りないものがある", "half.mjs", "half.mjs doesn't export stop.\nIts form."],
  ["読み込めない", "broken.mjs", "broken.mjs can't be loaded: no database\n"],
])("%sなら、そう言って投げる", async (_, path, reason) => {
  await expect(read(path)).rejects.toThrow(reason);
});
