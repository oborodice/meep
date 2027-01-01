import { mkdirSync, mkdtempSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./bundled-licenses.ts";

const TOP = { "git rev-parse --show-toplevel": "/repo" };
const BUILD = "npx vite build --sourcemap";
const OUTPUT = ".cloudflare/output/v1/workers/default";
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bundled-licenses-test-"));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function put(path: string, text: string) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
}
const putMap = (path: string, sources: string[]) =>
  put(`${OUTPUT}/${path}.map`, JSON.stringify({ sources }));

function putBuild() {
  putMap("bundle/index.js", [
    "../../node_modules/zod/a.js",
    "../../node_modules/hono/dist/a.js",
    "../../worker/index.ts",
  ]);
  putMap("assets/sw.js", ["../node_modules/@x/idb/index.js"]);
  putMap("assets/assets/start.js", [
    "../node_modules/@x/idb/index.js",
    "../node_modules/a/node_modules/new/i.js",
  ]);
  put(
    `${OUTPUT}/assets/licenses.txt`,
    "Text\n\n## hono 4.0.0 (MIT)\n\n## @x/idb 8.0.0 (ISC)\n\nabcde\n\n## tool 1.0.0 (MIT)\n\nabc\n\n## theme 5.0.0 (MIT)\n\nab\n",
  );
  put(
    "src/app.css",
    "@import '@x/styles/base' source('./');\n@import './own.css';\n@plugin \"theme\" {\n}\n@plugin 'theme/dark' {\n}\n",
  );
}

const printed = () => vi.mocked(console.log).mock.calls.map(([line]) => String(line));

it("ビルドに入ったパッケージごとに、入った場所と、licenses.txt にあるかを出す", () => {
  putBuild();
  const shell = fakeShell([], TOP);
  expect(main([], shell, () => dir)).toBe(0);
  expect(shell.ran).toContain(`git -C /repo worktree add -q --detach ${dir} HEAD`);
  expect(readlinkSync(join(dir, "node_modules"))).toBe("/repo/node_modules");
  expect(shell.ran).toContain(`(${dir}) ${BUILD}`);
  expect(printed().slice(1, 5)).toEqual([
    "  @x/idb (SW, app: ISC, 5)",
    "  hono (Worker: MIT, NO TEXT)",
    "  new (app: NOT IN licenses.txt)",
    "  zod (Worker: NOT IN licenses.txt)",
  ]);
});

it("CSS が読み込むパッケージと、ソースマップでは見つからない節も出す", () => {
  putBuild();
  main([], fakeShell([], TOP), () => dir);
  expect(printed().slice(5)).toEqual([
    "Brought in by src/app.css",
    "  @x/styles: NOT IN licenses.txt",
    "  theme: MIT, 2",
    "In licenses.txt, not found through source maps (code that a build tool adds has none)",
    "  tool",
  ]);
});

it("同じ名前の版が2つあれば、文のない方を隠さない", () => {
  putBuild();
  const both = "## hono 3.0.0 (MIT)\n\n## hono 4.0.0 (MIT)\n\nabc\n";
  put(`${OUTPUT}/assets/licenses.txt`, both);
  main([], fakeShell([], TOP), () => dir);
  expect(printed()).toContain("  hono (Worker: MIT, NO TEXT)");
  // ほかの節はない
  expect(printed().at(-1)).toBe("  none");
});

it("ソースマップがなければ、何も入っていないとは言わずに 1 で終わる", () => {
  mkdirSync(join(dir, OUTPUT), { recursive: true });
  expect(main([], fakeShell([], TOP), () => dir)).toBe(1);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("No source map in"));
});

it("ビルドが落ちたら、理由を出し、worktree を片付けて 1 で終わる", () => {
  const shell = fakeShell([BUILD], TOP);
  expect(main([], shell, () => dir)).toBe(1);
  expect(shell.ran.at(-1)).toBe(`git -C /repo worktree remove --force ${dir}`);
});

it("引数があれば、何もせずに使い方を出す", () => {
  const shell = fakeShell([], TOP);
  expect(main(["a"], shell, () => dir)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
});
