// デプロイと更新を、本物のアカウントに触れずに、リポジトリの写しで通して動かす。途中のコマンドを失敗させ、その後に何が残るかを見る。
// 外に出るコマンドは、stand-in.ts に置き換える。写しの origin は手元のフォルダで、cf にはサインインしていないフォルダを渡す
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import { appliedMigrations } from "../../audit/scripts/local-d1.ts";
import {
  ANSWER_NO_ENV,
  cloneFolder,
  commandsFile,
  FAIL_AFTER_ENV,
  FAIL_ENV,
  MADE_TO,
  NTH_ENV,
  quoted,
  readAccount,
  SKIP_ENV,
  stateFolder,
} from "./stand-in.ts";

// まだリリースしていない今のコミットに、写しの中でだけ付けるタグ
const NEXT = "next";
const USAGE = `usage: node .agents/project/audit-operations/scripts/rehearse.ts <folder> start <release>
       node .agents/project/audit-operations/scripts/rehearse.ts <folder> deploy [<what goes wrong>]
       node .agents/project/audit-operations/scripts/rehearse.ts <folder> update <release> [<what goes wrong>]
start clones the repository into the empty <folder> at <release>, as a self-hoster would; ${NEXT} is the last commit.
deploy and update run npm run deploy and npm run update there, with stand-ins for cf and mise,
then print the commands that ran and what is left. Nothing reaches Cloudflare or GitHub:
the real cf deploy talks to a made-up API on this machine, and what that got is printed too.
What goes wrong, for the commands that begin with <command>, such as "cf deploy":
  --fail <command>        it fails, and does nothing
  --fail-after <command>  it does its work, then fails, as when the answer is lost
  --skip <command>        it does nothing, and ends as if it had gone well
  --answer-no <command>   its question is answered with No, in a terminal of its own
  --nth <n>               only for the nth of those commands`;

// 出すものの見出し(rehearse-each-failure.ts も読む)
export const RAN = "== What ran";
export const LEFT = "== What is left";

const STAND_IN = join(import.meta.dirname, "stand-in.ts");

function writeStandIns(shell: Shell, folder: string): void {
  const bin = join(folder, "bin");
  mkdirSync(bin, { recursive: true });
  const real = (name: string) => shell.read("which", [name]);
  for (const command of [real("git"), real("npm"), "mise", "cf"]) {
    const file = join(bin, basename(command));
    const call = [process.execPath, STAND_IN, folder, command].map(quoted).join(" ");
    writeFileSync(file, `#!/bin/sh\nexec ${call} "$@"\n`);
    chmodSync(file, 0o755);
  }
}

// 写しの中で動かすときの環境。サインインの印になるもの(ホームの設定・環境変数)を渡さない
function environment(folder: string): Record<string, string | undefined> {
  const kept = Object.entries(process.env).filter(
    ([name]) => !/^(CLOUDFLARE|CF|WRANGLER)_/.test(name),
  );
  const home = join(folder, "home");
  return {
    ...Object.fromEntries(kept),
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    // パッケージは、いつもの置き場所から使い回す
    npm_config_cache: process.env.npm_config_cache ?? join(homedir(), ".npm"),
    PATH: `${join(folder, "bin")}:${process.env.PATH}`,
  };
}

export type Run = (args: string[], cwd: string, env: Record<string, string | undefined>) => number;
// 問いには答えない(cf は、端末でなければ、多くの問いを Yes とみなして進む。--answer-no は、stand-in.ts が端末につなぐ)
const npm: Run = (args, cwd, env) =>
  spawnSync("npm", args, { cwd, env, stdio: ["ignore", "inherit", "inherit"] }).status ?? 1;

// 元の checkout の場所。worktree の中から呼んでも、同じ場所を返す
const mainCheckout = (shell: Shell): string =>
  dirname(shell.read("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"]));

function start(shell: Shell, folder: string, release: string, run: Run): number {
  if (existsSync(folder) && readdirSync(folder).length > 0)
    throw new Error(`${folder} isn't empty`);
  mkdirSync(join(folder, "home"), { recursive: true });
  writeFileSync(commandsFile(folder), "");
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  const origin = join(folder, "origin.git");
  // 元の checkout から写し、今のコミットを足す。履歴の浅い clone の worktree から直に写すと、どこで切れているかの印が抜け、
  // 履歴を読めない。--update-shallow がないと、切れている所の違う履歴を、git は黙って取り寄せない
  shell.read("git", ["clone", "-q", "--bare", mainCheckout(shell), origin]);
  const headToNext = `HEAD:refs/tags/${NEXT}`;
  shell.read("git", ["--git-dir", origin, "fetch", "-q", "--update-shallow", top, headToNext]);
  shell.read("git", ["clone", "-q", origin, cloneFolder(folder)]);
  shell.read("git", ["-C", cloneFolder(folder), "checkout", "-q", release]);
  writeStandIns(shell, folder);
  const status = run(["ci"], cloneFolder(folder), environment(folder));
  if (status !== 0) return status;
  const example = readFileSync(join(cloneFolder(folder), ".dev.vars.example"), "utf8");
  writeFileSync(join(cloneFolder(folder), ".dev.vars.production"), example);
  console.log(`${cloneFolder(folder)} is at ${release}`);
  return 0;
}

function report(shell: Shell, folder: string, status: number): void {
  const { workers, databases, buckets, deployed } = readAccount(folder);
  const release = (commit: string) =>
    shell.read("git", ["-C", cloneFolder(folder), "describe", "--tags", "--always", commit]);
  const migrations = readdirSync(join(cloneFolder(folder), "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .toSorted();
  const tables = databases.map((name) => {
    const state = stateFolder(folder, name);
    const applied = existsSync(state) ? appliedMigrations(state) : [];
    const others = migrations.filter((migration) => !applied.includes(migration));
    return `${name}: ${applied.length} migrations applied; the clone's others: ${others.join(", ") || "none"}`;
  });
  console.log(`
${RAN}
${readFileSync(commandsFile(folder), "utf8").trimEnd()}
${LEFT}
exit code:   ${status}
clone:       ${release("HEAD")}
deployed:    ${deployed ? release(deployed) : "nothing"}
Workers:     ${workers.join(", ") || "none"}
D1:          ${tables.join("\n             ") || "none"}
R2:          ${buckets.join(", ") || "none"}`);
}

type Flags = Partial<Record<"fail" | "fail-after" | "skip" | "answer-no" | "nth", string>>;
// 起こすことを頼まれたコマンドの、初めの部分
const failing = (flags: Flags) =>
  flags.fail ?? flags["fail-after"] ?? flags.skip ?? flags["answer-no"];

function rehearse(shell: Shell, folder: string, command: string[], flags: Flags, run: Run): void {
  writeFileSync(commandsFile(folder), "");
  const status = run(command, cloneFolder(folder), {
    ...environment(folder),
    [FAIL_ENV]: flags.fail,
    [FAIL_AFTER_ENV]: flags["fail-after"],
    [SKIP_ENV]: flags.skip,
    [ANSWER_NO_ENV]: flags["answer-no"],
    [NTH_ENV]: flags.nth,
  });
  report(shell, folder, status);
  // 起こすはずのことが起きていないのに、うまくいったと取り違えないように
  const asked = failing(flags);
  if (asked && !readFileSync(commandsFile(folder), "utf8").includes(MADE_TO)) {
    throw new Error(
      `Nothing was made to go wrong: no such command ran, or it already failed by itself: ${asked}`,
    );
  }
}

// 起こすことと、その番号・リリースの組み合わせが、USAGE のとおりか
function fits(flags: Flags, [, action, ...rest]: string[]): boolean {
  if (flags.nth !== undefined && !(failing(flags) && /^[1-9]\d*$/.test(flags.nth))) return false;
  if (action === "start") return rest.length === 1 && Object.keys(flags).length === 0;
  return (action === "deploy" && rest.length === 0) || (action === "update" && rest.length === 1);
}

export function main(args: string[], shell: Shell, run: Run = npm): number {
  const string = { type: "string" } as const;
  const parsed = readArgs(
    { fail: string, "fail-after": string, skip: string, "answer-no": string, nth: string },
    ({ values, positionals }) => fits(values, positionals),
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const { positionals, values } = parsed;
  const [given, action, release] = positionals;
  const folder = resolve(given);
  try {
    if (action === "start") return start(shell, folder, release, run);
    if (!existsSync(cloneFolder(folder)))
      throw new Error(`${folder} has no clone: run start first`);
    const command = action === "deploy" ? ["run", "deploy"] : ["run", "update", "--", release];
    rehearse(shell, folder, command, values, run);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
