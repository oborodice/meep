import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAY_MS } from "#shared/time";
import {
  cooldownDays,
  githubRepo,
  latestLicense,
  main,
  newestPastCooldown,
  packageFacts,
  repositoryUrl,
  type Manifest,
} from "./package-facts.ts";
import { fakeShell } from "./test/fake-shell.ts";

const base: Manifest = { name: "pkg", version: "1.2.3" };
const fact = (p: Manifest, label: string) => new Map(packageFacts(p)).get(label);

describe("packageFacts", () => {
  it.each<[string, Partial<Manifest>]>([
    ["type が module", { type: "module" }],
    ["module で入口を示す", { module: "./index.mjs" }],
    ["exports の中で import の条件を書く", { exports: { ".": { import: "./index.mjs" } } }],
    [
      "exports の中で、条件を入れ子にして import を書く",
      { exports: { ".": { node: { import: "./index.mjs" } } } },
    ],
  ])("%s パッケージは、ES modules とする", (_, p) => {
    expect(fact({ ...base, ...p }, "ES module")).toBe("yes");
  });

  it("どれも書いていないパッケージは、ES modules ではないとする", () => {
    expect(fact({ ...base, exports: { ".": { require: "./index.cjs" } } }, "ES module")).toBe("no");
  });

  it.each<[string, Partial<Manifest>, string]>([
    ["types", { types: "./a.d.ts" }, "./a.d.ts"],
    ["typings", { typings: "./b.d.ts" }, "./b.d.ts"],
    ["exports の中の types の条件", { exports: { ".": { types: "./c.d.ts" } } }, "(in exports)"],
    [
      "exports の中で入れ子にした types の条件",
      { exports: { ".": { import: { types: "./d.d.ts", default: "./d.mjs" } } } },
      "(in exports)",
    ],
  ])("%s に書いた型を見つける", (_, p, shown) => {
    expect(fact({ ...base, ...p }, "types")).toBe(shown);
  });

  it("型がないときは、探す @types のパッケージの名前を出す(スコープ付きは __ でつなぐ)", () => {
    expect(fact({ ...base, name: "plain" }, "types")).toBe("none (look for @types/plain)");
    expect(fact({ ...base, name: "@scope/pkg" }, "types")).toBe(
      "none (look for @types/scope__pkg)",
    );
  });

  it("一緒に使うパッケージを、版の範囲と一緒に全部出し、なくても動くものには印を付ける", () => {
    const p: Manifest = {
      ...base,
      peerDependencies: { svelte: "^4.0.0 || ^5.0.0", vite: ">=6", sass: "^1.70.0" },
      peerDependenciesMeta: { vite: { optional: false }, sass: { optional: true } },
    };
    expect(fact(p, "peers")).toBe("svelte: ^4.0.0 || ^5.0.0; vite: >=6; sass: ^1.70.0 (optional)");
  });

  it("動く Node.js や npm の版の範囲を、全部出す", () => {
    const engines = { node: ">=20.19.0", npm: ">=10" };
    expect(fact({ ...base, engines }, "engines")).toBe("node: >=20.19.0; npm: >=10");
  });

  it("インストールの時に動くスクリプトだけを、名前と中身で出す", () => {
    const scripts = { preinstall: "a", postinstall: "c", test: "vitest", install: "b" };
    expect(fact({ ...base, scripts }, "install scripts")).toBe(
      "preinstall: a; install: b; postinstall: c",
    );
  });

  it("その版が出た日を、日付だけで出す", () => {
    const time = { "1.0.0": "2020-01-01T00:00:00.000Z", "1.2.3": "2025-05-12T10:20:30.000Z" };
    expect(fact({ ...base, time }, "released")).toBe("2025-05-12");
  });

  it("版・使うのをやめた知らせ・ライセンス・置き場所は、書いてあるとおりに出す", () => {
    const p: Manifest = {
      ...base,
      deprecated: "use other",
      license: "ISC",
      repository: { url: "git+https://github.com/o/n.git" },
    };
    expect(packageFacts(p)).toEqual(
      expect.arrayContaining([
        ["version", "1.2.3"],
        ["deprecated", "use other"],
        ["license", "ISC"],
        ["repository", "git+https://github.com/o/n.git"],
      ]),
    );
  });

  it("値がないものは、- と出す", () => {
    expect(packageFacts(base)).toEqual(
      expect.arrayContaining([
        ["released", "-"],
        ["deprecated", "-"],
        ["license", "-"],
        ["peers", "-"],
        ["engines", "-"],
        ["install scripts", "-"],
        ["repository", "-"],
      ]),
    );
  });
});

describe("cooldownDays", () => {
  it("npm の更新に書いた cooldown の日数を読む(ほかの更新の日数ではなく)", () => {
    const yaml = [
      "updates:",
      '  - package-ecosystem: "github-actions"',
      "    cooldown:",
      "      default-days: 3",
      '  - package-ecosystem: "npm"',
      "    cooldown:",
      "      default-days: 5",
    ].join("\n");
    expect(cooldownDays(yaml)).toBe(5);
  });

  it.each([
    ["cooldown を書いていない", 'updates:\n  - package-ecosystem: "npm"\n'],
    ["中身が空", ""],
  ])("%sなら、7日とする", (_, yaml) => {
    expect(cooldownDays(yaml)).toBe(7);
  });

  it("0日と書いてあれば、待たない", () => {
    const yaml = 'updates:\n  - package-ecosystem: "npm"\n    cooldown:\n      default-days: 0\n';
    expect(cooldownDays(yaml)).toBe(0);
  });
});

describe("newestPastCooldown", () => {
  const now = new Date("2026-12-22T00:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * DAY_MS).toISOString();

  it("出てから日数が過ぎた版のうち、いちばん新しい版を選ぶ(待っている間の新しい版は選ばない)", () => {
    const time = { "1.0.0": daysAgo(30), "1.1.0": daysAgo(10), "1.2.0": daysAgo(2) };
    expect(newestPastCooldown(time, 7, now)).toBe("1.1.0");
  });

  it("ちょうど日数が過ぎた版は選ぶ", () => {
    expect(newestPastCooldown({ "1.0.0": daysAgo(7) }, 7, now)).toBe("1.0.0");
  });

  it("出た日の順ではなく、版の数で比べる(古い系列の直しが後から出ても、新しい系列を選ぶ)", () => {
    const time = { "2.0.0": daysAgo(20), "1.9.9": daysAgo(10) };
    expect(newestPastCooldown(time, 7, now)).toBe("2.0.0");
  });

  it("桁を文字でなく数で比べる(1.10.0 は 1.9.0 より新しい)", () => {
    const time = { "1.9.0": daysAgo(20), "1.10.0": daysAgo(20) };
    expect(newestPastCooldown(time, 7, now)).toBe("1.10.0");
  });

  it("プレリリースの版と、版でない created・modified は選ばない", () => {
    const time = {
      created: daysAgo(100),
      "1.0.0": daysAgo(30),
      "2.0.0-beta.1": daysAgo(20),
      modified: daysAgo(10),
    };
    expect(newestPastCooldown(time, 7, now)).toBe("1.0.0");
  });

  it("日数が過ぎた版がなければ、何も返さない", () => {
    expect(newestPastCooldown({ "1.0.0": daysAgo(1) }, 7, now)).toBeUndefined();
  });
});

describe("repositoryUrl", () => {
  it("文字だけで書いた置き場所も、url を持つ形で書いた置き場所も読む", () => {
    expect(repositoryUrl({ ...base, repository: "github:owner/name" })).toBe("github:owner/name");
    expect(repositoryUrl({ ...base, repository: { url: "git+https://x/y.git" } })).toBe(
      "git+https://x/y.git",
    );
  });
});

describe("latestLicense", () => {
  it("版が1つなら、そのライセンスを返す", () => {
    expect(latestLicense('"MIT"')).toBe("MIT");
  });

  it("範囲に合う版が複数あると、いちばん新しい版(最後)のライセンスを返す", () => {
    expect(latestLicense('["ISC", "MIT"]')).toBe("MIT");
  });

  it("答えがない(見つからない)ときは、- を返す", () => {
    expect(latestLicense("")).toBe("-");
  });
});

describe("githubRepo", () => {
  it.each([
    "git+https://github.com/owner/name.git",
    "git://github.com/owner/name.git",
    "git@github.com:owner/name.git",
    "https://github.com/owner/name",
    "https://github.com/owner/name#readme",
    "github:owner/name",
    "owner/name",
  ])("%s から、持ち主と名前を取り出す", (url) => {
    expect(githubRepo(url)).toBe("owner/name");
  });

  it("名前に . があっても、.git だけを外す", () => {
    expect(githubRepo("git+https://github.com/owner/name.js.git")).toBe("owner/name.js");
  });

  it("GitHub でない置き場所には、何も返さない", () => {
    expect(githubRepo("https://gitlab.com/owner/name.git")).toBeUndefined();
    expect(githubRepo("gitlab:owner/name")).toBeUndefined();
    expect(githubRepo("")).toBeUndefined();
  });
});

describe("main", () => {
  it("渡した名前のパッケージを調べて、出す", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const view = "npm view pkg-x --json";
    const shell = fakeShell([], { [view]: JSON.stringify({ name: "pkg-x", version: "4.5.6" }) });
    expect(main(["pkg-x"], shell)).toBe(0);
    expect(shell.ran).toEqual([view]);
    expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/^version +4\.5\.6$/));
  });

  describe("待つ日数を書くファイル", () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString();
    const time = { "1.0.0": daysAgo(8), "1.1.0": daysAgo(6) };
    const shell = () =>
      fakeShell([], {
        "npm view pkg-x --json": JSON.stringify({ name: "pkg-x", version: "1.1.0", time }),
      });
    let folder: string;
    beforeEach(() => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      folder = mkdtempSync(join(tmpdir(), "package-facts-"));
    });
    afterEach(() => rmSync(folder, { recursive: true }));

    it("あれば、そこに書いた日数だけ待った版を出す", () => {
      const file = join(folder, "dependabot.yml");
      const npm = '  - package-ecosystem: "npm"\n    cooldown:\n      default-days: 5\n';
      writeFileSync(file, `updates:\n${npm}`);
      expect(main(["pkg-x"], shell(), pathToFileURL(file))).toBe(0);
      expect(console.log).toHaveBeenCalledWith(
        expect.stringMatching(/^to install +pkg-x@1\.1\.0 .*cooldown 5 days/),
      );
    });

    it("なければ、7日待った版を出す", () => {
      expect(main(["pkg-x"], shell(), pathToFileURL(join(folder, "none.yml")))).toBe(0);
      expect(console.log).toHaveBeenCalledWith(
        expect.stringMatching(/^to install +pkg-x@1\.0\.0 .*cooldown 7 days/),
      );
    });
  });

  it("パッケージが見つからなければ、理由を出して 1 で終わる", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(["pkg-x"], fakeShell(["npm view pkg-x --json"]))).toBe(1);
    expect(console.error).toHaveBeenCalledWith("failed: npm view pkg-x --json");
  });

  it.each(["@my-scope/pkg.x", "JSONStream", "q"])("%s も、名前として調べる", (name) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const view = `npm view ${name} --json`;
    const shell = fakeShell([], { [view]: JSON.stringify({ name, version: "4.5.6" }) });
    expect(main([name], shell)).toBe(0);
    expect(shell.ran).toEqual([view]);
  });

  it.each([
    [[]],
    [["pkg-x", "pkg-y"]],
    [["--all", "pkg-x"]],
    [[""]],
    [["pkg-x@1"]],
    [["@scope/pkg-x@1.2.3"]],
    [["@scope"]],
    [["./pkg-x"]],
    [["."]],
    [["--", "-x"]],
    [["owner/pkg-x"]],
  ])("引数が %j なら、何も調べずに、使い方を出して 2 で終わる", (args) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const shell = fakeShell([]);
    expect(main(args, shell)).toBe(2);
    expect(shell.ran).toEqual([]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("usage: node scripts/package-facts.ts"),
    );
  });
});
