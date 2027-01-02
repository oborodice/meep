import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { readSource } from "./audit/scripts/code/code-files.ts";
import { readImports } from "./audit/scripts/code/imports.ts";
import { WRONG_ARGS } from "./working-rules/scripts/args.ts";

// スクリプトは、リポジトリの一番上で、Claude Code が通る道のり(シンボリックリンクの .claude/skills/)を通して動かす
const root = join(import.meta.dirname, "../..");
const SKILLS = ".claude/skills";
const files = readdirSync(join(root, SKILLS))
  .map((skill) => `${skill}/scripts`)
  .filter((folder) => existsSync(join(root, SKILLS, folder)))
  .flatMap((folder) =>
    readdirSync(join(root, SKILLS, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => `${folder}/${name}`),
  );
const codeOf = (path: string) => readFileSync(join(root, SKILLS, path), "utf8");
// スクリプトとして動くのは入口(import.meta.main)を持つファイルだけで、部品はここで外れる
const scripts = files.filter((path) => codeOf(path).includes("if (import.meta.main)"));

// 引数を確かめる口。スクリプトは、仕事を始める前にどれかを呼び、知らないフラグなら、使い方を出して止まる
const CHECKS_ARGS = /\b(readArgs|showUsage|runOnPort)\(/;

// 1つを待つ上限。Playwright 等の重いものを読み込むスクリプトは、起動だけで時間がかかり、既定の5秒では、忙しい PC で時間切れになった。
// CPU が2つの PC で、4つのプロセスに CPU を使わせて測ると、一番遅くて10.1秒だったため、その約3倍にする(2026-12-25)
// spawnSync の間は Vitest の時間切れが働かないため、プロセスの方を先に止める(SIGTERM を無視するものがあるので SIGKILL)
const START_LIMIT = 30_000;

// 引数の確かめが壊れていても(audit-tests はわざと壊す)、git や gh を見つけられず、本当の仕事に進めないようにする。
// PATH を空にしたり消したりすると、OS の決めた場所を探すことがあるため、実在しないフォルダを渡す
const NO_COMMANDS = { PATH: "/nonexistent" };

describe("スキルのスクリプトを直接動かす", () => {
  it("スクリプトを拾う", () => {
    expect(scripts).toContain("work-issue/scripts/publish.ts");
  });

  it.each(scripts)(
    "%s は、直接動かすと動く(知らないフラグには、自分を動かすコマンドの使い方を出して止まる)",
    (script) => {
      // 引数を確かめないスクリプトは、動かすと本当に仕事を始める(マージ等)ため、動かさずに落とす
      expect(codeOf(script)).toMatch(CHECKS_ARGS);
      const { status, stderr } = spawnSync(
        process.execPath,
        [join(SKILLS, script), "--no-such-flag"],
        {
          cwd: root,
          encoding: "utf8",
          env: NO_COMMANDS,
          timeout: START_LIMIT,
          killSignal: "SIGKILL",
        },
      );
      // どこに入れても合うように、スキルを入れたフォルダを <skills> と書く
      expect(/usage: (node \S+)/.exec(stderr)?.[1]).toBe(`node <skills>/${script}`);
      expect(status).toBe(WRONG_ARGS);
    },
    START_LIMIT + 5_000,
  );
});

// 使い方の2行目からや、失敗したときの言葉にも、コマンドがある。どれも出させるのは難しいため、コードから拾う
describe("スキルのスクリプトが勧めるコマンド", () => {
  const commandsIn = (text: string) =>
    [...text.matchAll(/\bnode ([^\s"'`]+\.ts)\b|\bnpm run ([\w:-]*\w)/g)].map(
      ([, path, name]) => path?.replace("<skills>", SKILLS) ?? name ?? "",
    );
  const { scripts: named } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

  it("失敗したときの言葉のコマンドも拾う", () => {
    expect(commandsIn(codeOf("review-pr/scripts/change.ts"))).toContain(
      ".claude/skills/work-issue/scripts/squash.ts",
    );
  });

  it("動かすものは、どれもある", () => {
    const missing = files.flatMap((path) =>
      commandsIn(codeOf(path))
        .filter((command) => !(command in named) && !existsSync(join(root, command)))
        .map((command) => `${path}: ${command}`),
    );
    expect(missing).toEqual([]);
  });
});

// コードを読むパッケージ(audit/scripts/code/parser.ts)がないときに勧めるコマンド
const INSTALL = "npm install -D acorn @sveltejs/acorn-typescript";

describe("コードを読むスクリプト", () => {
  const read = (path: string) => readSource(join(import.meta.dirname, path));
  const reads = (path: string, seen = new Set<string>()): boolean => {
    if (path === "audit/scripts/code/parser.ts") return true;
    if (seen.has(path)) return false;
    seen.add(path);
    return readImports([path], read).some(
      ({ file, types }) => file !== undefined && !types && reads(file, seen),
    );
  };
  // ほかの仕事もする what-to-read.ts は、残りを出す(下で確かめる)
  const readers = scripts.filter(
    (path) => path !== "review-pr/scripts/what-to-read.ts" && reads(path),
  );

  it("拾う", () => {
    expect(readers).toContain("audit-refactoring/scripts/measure.ts");
  });

  // 何もない一覧や、途中までの一覧を出すと、調べて何もなかったように見える
  it.each(readers)(
    "%s は、パッケージがなければ、何も出さず、入れるコマンドを言って失敗する",
    (script) => {
      const top = mkdtempSync(join(tmpdir(), "without-"));
      onTestFinished(() => rmSync(top, { recursive: true, force: true }));
      writeFileSync(join(top, "A.svelte"), "<p>あ</p>");
      writeFileSync(join(top, "a.ts"), "let a: string;");
      spawnSync("git", ["init", "-q"], { cwd: top });
      // 引数にファイルが要るもの
      const files = /\/(?:breaks|texts)\.ts$/.test(script) ? ["A.svelte", "a.ts"] : [];
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        [join(root, SKILLS, script), ...files],
        { cwd: top, encoding: "utf8", timeout: START_LIMIT },
      );
      expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
      expect(stderr).toContain(INSTALL);
    },
  );
});

// スキルの外のプロジェクトで、スキルの置き場所(ここ)のファイルを、そのプロジェクトのものと取り違えないか
describe("パッケージもここの決まりもない、ほかのプロジェクトで動かす what-to-read.ts", () => {
  function elsewhere(files: Record<string, string>) {
    const top = mkdtempSync(join(tmpdir(), "elsewhere-"));
    onTestFinished(() => rmSync(top, { recursive: true, force: true }));
    const git = (...args: string[]) =>
      spawnSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", ...args], {
        cwd: top,
      });
    const commit = (added: Record<string, string>) => {
      for (const [path, text] of Object.entries(added)) {
        mkdirSync(dirname(join(top, path)), { recursive: true });
        writeFileSync(join(top, path), text);
      }
      git("add", "-A");
      git("commit", "-q", "--no-verify", "--no-gpg-sign", "-m", "Change");
    };
    git("init", "-q");
    commit({ "README.md": "a", ...files });
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    commit({ "a.js": "a();" });
    return (...args: string[]) => {
      const script = join(import.meta.dirname, "review-pr/scripts/what-to-read.ts");
      const options = { cwd: top, encoding: "utf8", timeout: START_LIMIT } as const;
      return spawnSync(process.execPath, [script, ...args], options).stdout;
    };
  }

  it("測れないと言って、残りを出す。ここだけの観点(sync)は出さない", () => {
    const printed = elsewhere({})("--base", "main");
    expect(printed).toContain("Functions and files not measured");
    expect(printed).toContain(INSTALL);
    expect(printed).toContain("\n- security, ");
    expect(printed).not.toContain("\n- sync, ");
  });

  it("コードを読むパッケージを読み込めなければ、コードのせいにせず、わけと入れるコマンドを1度だけ言う", () => {
    const run = elsewhere({
      "node_modules/acorn/package.json": '{ "version": "8.19.2", "main": "index.js" }',
      "node_modules/acorn/index.js": 'throw new Error("cut off");',
      "node_modules/@sveltejs/acorn-typescript/package.json":
        '{ "version": "1.0.13", "main": "index.js" }',
      "node_modules/@sveltejs/acorn-typescript/index.js": "",
    });
    const printed = run("--base", "main");
    expect(printed.split("acorn can't be loaded: cut off")).toHaveLength(2);
    expect(printed.split(INSTALL)).toHaveLength(2);
    expect(printed).not.toContain("can't be parsed");
  });

  it("そのプロジェクトの基準も、つないで出す", () => {
    const run = elsewhere({ ".agents/project/criteria/own.md": "# Own\n\n## Here\n\n- **Z1**: a" });
    expect(run("--headings")).toContain("\n- own, Here");
    expect(run("--viewpoint", "own")).toContain("- **Z1**: a");
  });
});
