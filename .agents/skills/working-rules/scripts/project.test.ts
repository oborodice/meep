import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { fromProject, projectRoot } from "./project.ts";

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

it("パッケージは、動かしたプロジェクトのものを読み込む。なければ、名前とわけを言う", () => {
  const top = folder();
  vi.spyOn(process, "cwd").mockReturnValue(top);
  mkdirSync(join(top, "node_modules/own"), { recursive: true });
  writeFileSync(join(top, "node_modules/own/index.js"), 'exports.from = "the project";');
  mkdirSync(join(top, "node_modules/broken"));
  writeFileSync(join(top, "node_modules/broken/index.js"), 'throw new Error("no binding");');
  expect(fromProject("own")).toEqual({ from: "the project" });
  expect(() => fromProject("gone")).toThrow(
    "the project lacks the package gone, which this script needs",
  );
  expect(() => fromProject("broken")).toThrow(
    "the project's package broken can't be loaded: no binding",
  );
});
