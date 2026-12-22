import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { bundleSize, findOutput, main, sizes } from "./bundle-size.ts";
import { fakeShell } from "./test/fake-shell.ts";
import { HOUR_MS } from "#shared/time";

vi.mock("node:fs", { spy: true });
const realFs = await vi.importActual<typeof import("node:fs")>("node:fs");

const BUILD = "npm run -s build";

let top: string;
let tmp: string;
beforeEach(() => {
  top = mkdtempSync(join(tmpdir(), "bundle-size-top-"));
  tmp = mkdtempSync(join(tmpdir(), "bundle-size-ref-"));
});
afterEach(() => {
  rmSync(top, { recursive: true });
  // ref を取り出せなかったテストでは、もう消えている
  rmSync(tmp, { recursive: true, force: true });
});

// dir の中に、中身を書いたファイルを置く。age だけ前に書いたことにする(負なら後に)
function put(dir: string, path: string, content: string, age = 0) {
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  const time = new Date(Date.now() - age);
  utimesSync(file, time, time);
}

// gzip した大きさを、出力と同じ形の行にする
const line = (content: string, name: string) =>
  `${String(gzipSync(content, { level: 9 }).length).padStart(8)}  ${name}`;

// ビルドが今書いたことにする Service Worker
const putBuilt = (dir: string, path: string) => put(dir, path, "self.skipWaiting;", -HOUR_MS);

describe("sizes", () => {
  it("JS と CSS を数えて合計し、Service Worker と WebAssembly は合計に入れずに別に出す", () => {
    const app = "export const app = 'app'.repeat(40);";
    const style = "body { color: red; }".repeat(10);
    const workbox = "export const w = 1;";
    put(top, "assets/b-app.js", app);
    put(top, "assets/a-style.css", style);
    put(top, "assets/c-workbox.mjs", workbox);
    put(top, "assets/enc.wasm", "wasm".repeat(30));
    put(top, "sw.js", "sw".repeat(20));
    put(top, "assets/sw.mjs", "module sw");
    put(top, "index.html", "<html></html>");
    const total = [app, style, workbox].reduce(
      (sum, content) => sum + gzipSync(content, { level: 9 }).length,
      0,
    );
    expect(sizes(top)).toBe(
      [
        line(style, "assets/a-style.css"),
        line(app, "assets/b-app.js"),
        line(workbox, "assets/c-workbox.mjs"),
        `${String(total).padStart(8)}  total of the JS and CSS above (bytes, gzip)`,
        "not counted (Service Worker, WebAssembly):",
        line("wasm".repeat(30), "assets/enc.wasm"),
        line("module sw", "assets/sw.mjs"),
        line("sw".repeat(20), "sw.js"),
      ].join("\n"),
    );
  });

  it("フォルダの一覧が名前の順でなくても、名前の順に出す", () => {
    put(top, "b.js", "b");
    put(top, "a/z.js", "z");
    put(top, "a.css", "a");
    // 一覧の順はファイルシステムが決める。逆の順で返して、名前の順にしたのは sizes だと確かめる
    onTestFinished(() => {
      vi.mocked(readdirSync).mockReset();
    });
    vi.mocked(readdirSync).mockImplementation(((...args: Parameters<typeof readdirSync>) =>
      realFs.readdirSync(...args).reverse()) as typeof readdirSync);
    expect(sizes(top).split("\n").slice(0, 3)).toEqual([
      line("a", "a.css"),
      line("z", "a/z.js"),
      line("b", "b.js"),
    ]);
  });
});

describe("findOutput", () => {
  it("since の後に書かれた sw.js のあるフォルダを、出力先とする", () => {
    put(top, "old/sw.js", "old", HOUR_MS);
    putBuilt(top, "dist/sw.js");
    expect(findOutput(top, Date.now())).toBe(join(top, "dist"));
  });

  it("node_modules の中の sw.js は、出力先としない", () => {
    putBuilt(top, "node_modules/pkg/sw.js");
    expect(() => findOutput(top, Date.now())).toThrow("no sw.js from this build");
  });

  it("since の後に書かれた sw.js がなければ、止める", () => {
    put(top, "dist/sw.js", "old", HOUR_MS);
    expect(() => findOutput(top, Date.now())).toThrow("no sw.js from this build");
  });
});

describe("bundleSize", () => {
  it("ref がなければ、その場でビルドして数える", () => {
    putBuilt(top, "dist/sw.js");
    const shell = fakeShell([], { "git rev-parse --show-toplevel": top });
    expect(bundleSize(shell)).toBe(sizes(join(top, "dist")));
    expect(shell.ran).toEqual(["git rev-parse --show-toplevel", `(${top}) ${BUILD}`]);
  });

  it("ref を渡せば、取り寄せてから一時的な worktree でビルドして数え、worktree を消す", () => {
    putBuilt(tmp, "dist/sw.js");
    const shell = fakeShell([], { "git rev-parse --show-toplevel": top });
    expect(bundleSize(shell, "origin/main", () => tmp)).toBe(sizes(join(tmp, "dist")));
    expect(shell.ran).toEqual([
      "git rev-parse --show-toplevel",
      `git -C ${top} fetch -q`,
      `git -C ${top} worktree add -q --detach ${tmp} origin/main`,
      `cp -cR ${join(top, "node_modules")} ${join(tmp, "node_modules")}`,
      `(${tmp}) ${BUILD}`,
      `git -C ${top} worktree remove --force ${tmp}`,
    ]);
  });

  it("node_modules を写せなければ、worktree で入れ直す", () => {
    putBuilt(tmp, "dist/sw.js");
    const copy = `cp -cR ${join(top, "node_modules")} ${join(tmp, "node_modules")}`;
    const shell = fakeShell([copy], { "git rev-parse --show-toplevel": top });
    bundleSize(shell, "origin/main", () => tmp);
    expect(shell.ran).toContain(`(${tmp}) npm ci --silent`);
  });

  it("ref を取り出せなければ、一時的なフォルダを消して止める", () => {
    const add = `git -C ${top} worktree add -q --detach ${tmp} no-such-ref`;
    const shell = fakeShell([add], { "git rev-parse --show-toplevel": top });
    expect(() => bundleSize(shell, "no-such-ref", () => tmp)).toThrow(add);
    expect(existsSync(tmp)).toBe(false);
    expect(shell.ran.at(-1)).toBe(add);
  });

  it("ビルドが落ちても、worktree を消す", () => {
    const shell = fakeShell([BUILD], { "git rev-parse --show-toplevel": top });
    expect(() => bundleSize(shell, "origin/main", () => tmp)).toThrow(BUILD);
    expect(shell.ran.at(-1)).toBe(`git -C ${top} worktree remove --force ${tmp}`);
  });
});

describe("main", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  it("ref を渡さなければ、その場でビルドして、数えたものを出す", () => {
    putBuilt(top, "dist/sw.js");
    const shell = fakeShell([], { "git rev-parse --show-toplevel": top });
    expect(main([], shell)).toBe(0);
    expect(shell.ran).toEqual(["git rev-parse --show-toplevel", `(${top}) ${BUILD}`]);
    expect(console.log).toHaveBeenCalledWith(sizes(join(top, "dist")));
  });

  it("ref を渡せば、その版を一時的な worktree でビルドする", () => {
    putBuilt(tmp, "dist/sw.js");
    const shell = fakeShell([], { "git rev-parse --show-toplevel": top });
    expect(main(["v1.2.3"], shell, () => tmp)).toBe(0);
    expect(shell.ran).toContain(`git -C ${top} worktree add -q --detach ${tmp} v1.2.3`);
    expect(shell.ran).toContain(`(${tmp}) ${BUILD}`);
  });

  it("ビルドが落ちれば、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([BUILD], { "git rev-parse --show-toplevel": top });
    expect(main([], shell)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(`failed: ${BUILD}`);
  });

  it.each([[["v1.2.3", "v1.2.4"]], [["--ref", "v1.2.3"]]])(
    "引数が %j なら、何もビルドせずに、使い方を出して 2 で終わる",
    (args) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const shell = fakeShell([], { "git rev-parse --show-toplevel": top });
      expect(main(args, shell, () => tmp)).toBe(2);
      expect(shell.ran).toEqual([]);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("usage: node scripts/bundle-size.ts"),
      );
    },
  );
});
