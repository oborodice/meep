import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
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
    expect(commandsIn(codeOf("audit/scripts/app/sign-in-refusal.ts"))).toContain(
      ".claude/skills/audit/scripts/app/prepare.ts",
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
