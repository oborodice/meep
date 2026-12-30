import { execFileSync } from "node:child_process";
import { matchesGlob } from "node:path";
import { describe, expect, it, vi } from "vitest";
import config from "../vitest.config.ts";

// プロジェクトごとの、名前と、それが流すファイルの選び方
const projects = (config.test?.projects ?? []).map((project) => {
  if (typeof project !== "object" || !("test" in project) || !project.test)
    throw new Error("a project without its settings in vitest.config.ts");
  const { name, include = [], exclude = [] } = project.test;
  return { name, include, exclude };
});

// Vitest と違い、matchesGlob の ** は . で始まるフォルダ(.agents/)を飛ばすため、. を除いて比べる
const undotted = (path: string) => path.replace(/^\./, "");

const projectsOf = (path: string) => {
  const matches = (globs: string[]) =>
    globs.some((glob) => matchesGlob(undotted(path), undotted(glob)));
  return projects
    .filter(({ include, exclude }) => matches(include) && !matches(exclude))
    .map(({ name }) => name);
};

// まだコミットしていないものも入る
const files = ["--cached", "--others", "--exclude-standard", "--deduplicate"];
const tests = execFileSync("git", ["ls-files", ...files, "*.test.ts"], { encoding: "utf8" })
  .trimEnd()
  .split("\n");

// どのプロジェクトにも合わないテストは、流れないまま、誰も気付かない
describe("テストのファイルは、どれもちょうど1つのプロジェクトで流れる", () => {
  it("ファイルの種類と場所で、プロジェクトが決まる", () => {
    expect(projectsOf("src/a.test.ts")).toEqual(["unit"]);
    expect(projectsOf("src/a.browser.test.ts")).toEqual(["browser"]);
    expect(projectsOf(".agents/a.browser.test.ts")).toEqual(["scripts-browser"]);
    expect(projectsOf("worker/a.integration.test.ts")).toEqual(["worker"]);
    expect(projectsOf("scripts/a.integration.test.ts")).toEqual([]);
  });

  it("どこにも合わないファイルも、2つに合うファイルもない", () => {
    expect(tests).toContain("tests/vitest.config.test.ts");
    expect(tests.filter((path) => projectsOf(path).length !== 1)).toEqual([]);
  });
});

// 版の比べ方は vite/node-version.test.ts で確かめる。ここでは、動いている版が、比べる所に渡るかを見る
it("動いている Node.js が mise.toml の指す版と違えば、設定を読む所で止まる", async () => {
  const versions = { ...process.versions, node: "0.0.0" };
  vi.stubGlobal("process", Object.create(process, { versions: { value: versions } }));
  vi.resetModules();

  await expect(import("../vitest.config.ts")).rejects.toThrow("the tests run on 0.0.0");
});
