import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { projectRoot } from "./project.ts";

function folder(): string {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "project-")));
  onTestFinished(() => rmSync(top, { recursive: true, force: true }));
  mkdirSync(join(top, "src/lib"), { recursive: true });
  return top;
}

it("下のフォルダで動かしても、一番上を返す。worktree(.git がファイル)でも同じ", () => {
  const top = folder();
  mkdirSync(join(top, ".git"));
  expect(projectRoot(join(top, "src/lib"))).toBe(top);
  writeFileSync(join(top, "src/.git"), "gitdir: elsewhere");
  expect(projectRoot(join(top, "src/lib"))).toBe(join(top, "src"));
});

it("git のないところでは、動かしたフォルダを返す", () => {
  const inside = join(folder(), "src");
  expect(projectRoot(inside)).toBe(inside);
});
