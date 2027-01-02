import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import {
  commandOf,
  fromProject,
  howToAdd,
  NoPackage,
  projectRoot,
  versionInProject,
} from "./project.ts";
import { startIn } from "./test/project.ts";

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
  expect(() => fromProject("broken")).toThrow(
    "the project's package broken can't be loaded: no binding",
  );
});

// 中の道のりを読み込むパッケージも、入れるときは、パッケージの名前で言う
it.each([
  ["gone", "gone"],
  ["gone/inside", "gone"],
  ["@a/gone/inside", "@a/gone"],
])("%s がなければ、%s を入れるコマンドを言う", (name, added) => {
  vi.spyOn(process, "cwd").mockReturnValue(folder());
  expect(() => fromProject(name)).toThrow(
    new NoPackage(
      `the project lacks the package ${name}, which this script needs. Once the project's owner agrees, this adds it: npm install -D ${added}`,
    ),
  );
});

it("svelte は、なくても、入れるように勧めない", () => {
  vi.spyOn(process, "cwd").mockReturnValue(folder());
  expect(() => fromProject("svelte/compiler")).toThrow(
    new NoPackage("the project lacks the package svelte/compiler, which this script needs"),
  );
});

// svelte も、並ぶなら、足すのではないので言う
it.each([
  [["@a/gone/inside"], "@a/gone"],
  [["svelte/compiler"], "svelte"],
  [["@a/gone", "svelte"], "@a/gone and svelte"],
])(
  "package.json に並ぶ %j がなければ、足すのではなく、プロジェクトのものを入れるように言う",
  (names, listed) => {
    startIn({ "package.json": '{ "devDependencies": { "@a/gone": "1", "svelte": "1" } }' });
    expect(howToAdd(...names)).toBe(
      `. package.json lists ${listed}: install the project's packages first (npm ci)`,
    );
  },
);

it("package.json に並び、入ってもいるもの(古い版等)は、入れ直すコマンドを言う", () => {
  startIn({
    "package.json": '{ "devDependencies": { "own": "1" } }',
    "node_modules/own/package.json": '{ "version": "1.0.0" }',
    "node_modules/own/index.js": "",
  });
  expect(howToAdd("own")).toContain("npm install -D own");
});

it("コマンドは、下のフォルダで動かしても、プロジェクトに入っているものの場所を返す", () => {
  const top = startIn({ "node_modules/.bin/vite": "", "src/a.ts": "" });
  vi.spyOn(process, "cwd").mockReturnValue(join(top, "src"));
  expect(commandOf("vite")).toBe(join(top, "node_modules/.bin/vite"));
});

// 道具を選ぶのはプロジェクトなので、使わないものを足すようには勧めない
it.each([
  ["package.json がなければ、使わない", {}, "the project doesn't use vite, which this script runs"],
  [
    "package.json に並ばなければ、使わない",
    { "package.json": '{ "devDependencies": { "vitest": "1" } }' },
    "the project doesn't use vite, which this script runs",
  ],
  [
    "並ぶのになければ、まだ入れていない",
    { "package.json": '{ "devDependencies": { "vite": "1" } }' },
    "the project's vite, which this script runs, isn't installed here yet: install its packages first (npm ci)",
  ],
])("コマンドがなく、%sと言う", (_, files: Record<string, string>, message) => {
  startIn(files);
  expect(() => commandOf("vite")).toThrow(new Error(message));
});

it("パッケージの版は、読み込むファイルから上の、版のある package.json から読む。なければ undefined", () => {
  const top = folder();
  vi.spyOn(process, "cwd").mockReturnValue(top);
  const own = join(top, "node_modules/own");
  mkdirSync(join(own, "dist"), { recursive: true });
  writeFileSync(join(own, "package.json"), '{ "version": "1.2.3", "main": "dist/index.js" }');
  writeFileSync(join(own, "dist/package.json"), '{ "type": "commonjs" }');
  writeFileSync(join(own, "dist/index.js"), "");
  expect(versionInProject("own")).toBe("1.2.3");
  expect(versionInProject("gone")).toBeUndefined();
});
