import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { FORM, readApp } from "./app-file.ts";
import { fakeApp } from "./test/app.ts";

it("形を言う文は、ファイルが外に出すものを、どれも挙げている", () => {
  for (const name of [
    "device",
    "prepareTab",
    ...Object.keys(fakeApp()).filter((name) => name !== "many"),
  ])
    expect(FORM).toMatch(new RegExp(`\\n  ${name}\\b`));
});

it("プロジェクトにファイルがなければ、どの道のりに、どんな形で要るかを言う", async () => {
  const top = mkdtempSync(join(tmpdir(), "app-file-"));
  onTestFinished(() => rmSync(top, { recursive: true }));
  vi.spyOn(process, "cwd").mockReturnValue(top);
  await expect(readApp("prepare")).rejects.toThrow(
    `The project lacks .agents/project/audit-performance/app.ts.\n${FORM}`,
  );
  expect(existsSync(join(top, ".agents"))).toBe(false);
});
