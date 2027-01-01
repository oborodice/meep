import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import { WRONG_ARGS } from "./args.ts";
import { missingIn, npmScriptsIn, scriptsIn } from "./test/commands.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

// スクリプトとして動くのは入口(import.meta.main)を持つファイルだけで、部品はここで外れる
const isScript = (path: string) => readFileSync(path, "utf8").includes("if (import.meta.main)");

// skill のスクリプトは、Claude Code が通る道のり(シンボリックリンクの .claude/skills/)を通す
const skillFolders = readdirSync(new URL("../.claude/skills/", import.meta.url))
  .map((skill) => `.claude/skills/${skill}/scripts`)
  .filter((dir) => existsSync(`${root}${dir}`));
const files = ["scripts", ...skillFolders].flatMap((dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => `${dir}/${name}`),
);
const scripts = files.filter((path) => isScript(`${root}${path}`));

// そのスクリプトを動かすコマンド。スキルのものは、どこに入れても合うように、そのフォルダを <skills> と書く。
// package.json に名前があれば、それでも動く(npm run deploy 等)
const commandsOf = (script: string): string[] => [
  `node ${script.replace(/^\.claude\/skills\//, "<skills>/")}`,
  ...Object.entries(packageJson.scripts)
    .filter(([, command]) => command === `node ${script}`)
    .map(([name]) => `npm run ${name}`),
];

// 引数を確かめる口。スクリプトは、仕事を始める前にどれかを呼び、知らないフラグなら、使い方を出して止まる
const CHECKS_ARGS = /\b(readArgs|showUsage|runOnPort)\(/;

// 1つを待つ上限。Playwright 等の重いものを読み込むスクリプトは、起動だけで時間がかかり、既定の5秒では、忙しい PC で時間切れになった。
// CPU が2つの PC で、4つのプロセスに CPU を使わせて測ると、一番遅くて10.1秒だったため、その約3倍にする(2026-12-25)
// spawnSync の間は Vitest の時間切れが働かないため、プロセスの方を先に止める(SIGTERM を無視するものがあるので SIGKILL)
const START_LIMIT = 30_000;

// 引数の確かめが壊れていても(audit-tests はわざと壊す)、git や cf を見つけられず、デプロイ等の本当の仕事に進めないようにする。
// PATH を空にしたり消したりすると、OS の決めた場所を探すことがあるため、実在しないフォルダを渡す
const NO_COMMANDS = { PATH: "/nonexistent" };

describe("スクリプトを直接動かす", () => {
  it("scripts/ のスクリプトも、スキルのスクリプトも拾う", () => {
    expect(scripts).toEqual(
      expect.arrayContaining(["scripts/deploy.ts", ".claude/skills/work-issue/scripts/publish.ts"]),
    );
  });

  it.each(scripts)(
    "%s は、直接動かすと動く(知らないフラグには、自分を動かすコマンドの使い方を出して止まる)",
    (script) => {
      // 引数を確かめないスクリプトは、動かすと本当に仕事を始める(デプロイ等)ため、動かさずに落とす
      expect(readFileSync(`${root}${script}`, "utf8")).toMatch(CHECKS_ARGS);
      const { status, stderr } = spawnSync(process.execPath, [script, "--no-such-flag"], {
        cwd: root,
        encoding: "utf8",
        env: NO_COMMANDS,
        timeout: START_LIMIT,
        killSignal: "SIGKILL",
      });
      expect(commandsOf(script)).toContain(/usage: ((?:node|npm run) \S+)/.exec(stderr)?.[1]);
      expect(status).toBe(WRONG_ARGS);
    },
    START_LIMIT + 5_000,
  );
});

// 使い方の2行目からや、失敗したときの言葉にも、コマンドがある。どれも出させるのは難しいため、コードから拾う
describe("スクリプトが勧めるコマンド", () => {
  const codeOf = (path: string) => readFileSync(`${root}${path}`, "utf8");

  it("使い方の2行目からのコマンドも、失敗したときの言葉のコマンドも拾う", () => {
    expect(scriptsIn(codeOf("scripts/break-check.ts"))).toHaveLength(3);
    expect(scriptsIn(codeOf(".claude/skills/audit/scripts/app/sign-in-refusal.ts"))).toEqual([
      ".agents/skills/audit/scripts/app/prepare.ts",
    ]);
    expect(npmScriptsIn(codeOf("scripts/db-check.ts"))).toContain("db:generate");
  });

  it("動かすものは、どれもある", () => {
    const missing = files.flatMap((path) =>
      missingIn(codeOf(path)).map((command) => `${path}: ${command}`),
    );
    expect(missing).toEqual([]);
  });
});
