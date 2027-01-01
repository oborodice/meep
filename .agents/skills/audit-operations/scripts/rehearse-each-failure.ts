// デプロイか更新を1度通して、動いたコマンドを知り、その1つ1つを失敗させては、もう一度動かす。
// 毎回、始める前の状態に戻してから動かす。動かし方と、残ったものの出し方は rehearse.ts
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { LEFT, RAN } from "./rehearse.ts";
import { cloneFolder } from "./stand-in.ts";

const USAGE = `usage: node <skills>/audit-operations/scripts/rehearse-each-failure.ts <folder> deploy
       node <skills>/audit-operations/scripts/rehearse-each-failure.ts <folder> update <release>
Runs the deploy or the update once without a failure, in a <folder> that rehearse.ts start made. Then, for
each command that ran: makes it fail, makes it look failed after its work, and answers No where cf may ask (<folder>/runs shows whether it did);
each time from the state that <folder> is in now, and once more without a failure from what is left.
Prints what each run ended with, and keeps its whole output in <folder>/runs. Otherwise <folder> ends as it
began, also after Ctrl-C; a signal to this process alone is ignored. Takes about four
minutes for a deploy and, on a busy machine, up to half an hour for an update.`;

const REHEARSE = join(import.meta.dirname, "rehearse.ts");

// rehearse.ts の1回。output は全部の出力、ran は動いたコマンド(失敗させた回には、起こしたことの行も混ざる)、left は残ったもの、told は、失敗したときに、人が最後に読む行
type Run = { output: string; ran: string[]; exitCode: string; left: string[]; told: string };

const SUCCEEDED = "exit code: 0";

const lines = (text: string) => text.split("\n").filter((line) => line.trim() !== "");

function readRun(output: string): Run {
  const [before = "", after] = output.split(`${RAN}\n`);
  const [ran = "", left] = (after ?? "").split(`${LEFT}\n`);
  if (left === undefined) throw new Error(`The rehearsal didn't come about:\n${output}`);
  const [exitCode = "", ...rest] = lines(left);
  // R2 の行が最後。その後ろには、Node.js の警告等が続くことがある
  const end = rest.findIndex((line) => line.startsWith("R2:")) + 1;
  return {
    output,
    ran: lines(ran),
    exitCode: exitCode.replace(/ +/g, " "),
    left: rest.slice(0, end),
    told: lines(before).at(-1) ?? "",
  };
}

function rehearse(shell: Shell, args: string[]): Run {
  // エラーの出力も、人が見る順に混ぜて受け取る
  const command = [process.execPath, REHEARSE, ...args];
  const { output, stopped, succeeded } = shell.attempt("sh", [
    "-c",
    'exec "$@" 2>&1',
    "sh",
    ...command,
  ]);
  if (stopped) throw new Error("Stopped");
  const run = readRun(output);
  // 頼んだことが起きなければ、rehearse.ts は、訳を最後に出して、失敗する。残ったものは、何の答えにもならない
  return succeeded ? run : { ...run, exitCode: `it didn't happen: ${lines(output).at(-1)}` };
}

// 写しと、代わりのアカウントを、今の状態に戻す関数と、そのための控えを消す関数を返す
function remember(shell: Shell, folder: string): { restore: () => void; forget: () => void } {
  const clone = cloneFolder(folder);
  const kept = join(folder, "before");
  // 途中で殺された回の、変わったままの状態を、始めの状態と取り違えないように
  if (existsSync(kept))
    throw new Error(`An earlier run was cut off and left ${folder} changed: start a new folder`);
  // 写しを読めずに止まるなら、控えを残す前に
  const commit = shell.read("git", ["-C", clone, "rev-parse", "HEAD"]);
  mkdirSync(kept);
  const parts = ["account.json", "account", relative(folder, join(clone, ".cloudflare"))];
  const copy = (from: string, to: string) => {
    for (const part of parts) {
      rmSync(join(to, part), { recursive: true, force: true });
      if (existsSync(join(from, part)))
        cpSync(join(from, part), join(to, part), { recursive: true });
    }
  };
  // npm が入れたものの控え。入れ直しで変わる
  const installed = join(clone, "node_modules/.package-lock.json");
  const packages = () => (existsSync(installed) ? readFileSync(installed, "utf8") : "");
  const before = packages();
  try {
    copy(folder, kept);
  } catch (error) {
    // まだ何も変えていないため、途中までの控えは要らない
    rmSync(kept, { recursive: true, force: true });
    throw error;
  }
  const restore = () => {
    copy(kept, folder);
    shell.read("git", ["-C", clone, "checkout", "-q", commit]);
    if (packages() === before) return;
    const npm = join(folder, "bin/npm");
    try {
      shell.read(npm, ["ci"], clone);
    } catch (error) {
      throw new Error(`${failureText(error)}\nRun in ${clone}: ${npm} ci\nThen delete ${kept}`, {
        cause: error,
      });
    }
  };
  return { restore, forget: () => rmSync(kept, { recursive: true, force: true }) };
}

type Failure = { line: string; flags: string[]; what: string };

// 動いたコマンドの1つ1つに、起こすこと
export function failuresOf(ran: string[]): Failure[] {
  return ran.flatMap((line, i) => {
    // 初めは、頼んだコマンドそのもの。mise exec の行は、すぐ次の行と同じコマンド
    if (i === 0 || line.startsWith("mise exec ")) return [];
    // 秘密の値を渡す一時ファイルの名前は、動かすたびに変わる
    const start = line.replace(/ --secrets-file .*/, "");
    // rehearse.ts は、同じ文字で始まるコマンドを数える
    const nth = ran.slice(0, i + 1).filter((other) => other.startsWith(start)).length;
    const failure = (flag: string, what: string) => ({
      line,
      flags: [flag, start, "--nth", String(nth)],
      what,
    });
    return [
      failure("--fail", "made to fail"),
      failure("--fail-after", "made to look failed after its work"),
      // 読むだけの一覧は、何も聞かない。端末につなぐと、版の見出しも出て、deploy.ts が読む JSON が壊れる
      ...(line.startsWith("cf ") && !/^cf [a-z0-9 ]+ list /.test(line)
        ? [failure("--answer-no", "with No to whatever it asked")]
        : []),
    ];
  });
}

function tryEach(shell: Shell, folder: string, command: string[]): void {
  const logs = join(folder, "runs");
  const run = (name: string, flags: string[] = []) => {
    const result = rehearse(shell, [folder, ...command, ...flags]);
    writeFileSync(join(logs, `${name}.txt`), result.output);
    return result;
  };
  const { restore, forget } = remember(shell, folder);
  rmSync(logs, { recursive: true, force: true });
  mkdirSync(logs);
  try {
    const whole = run("0");
    if (whole.exitCode !== SUCCEEDED)
      throw new Error(`Without a failure, it already fails: ${join(logs, "0.txt")}`);
    console.log(`0 without a failure: ${whole.exitCode}\n    ${whole.left.join("\n    ")}`);
    for (const [i, { line, flags, what }] of failuresOf(whole.ran).entries()) {
      restore();
      const failed = run(`${i + 1}`, flags);
      const again = run(`${i + 1}-again`);
      const same =
        again.exitCode === whole.exitCode && again.left.join("\n") === whole.left.join("\n");
      console.log(`${i + 1} ${line}, ${what}: ${failed.exitCode}
    ${[...failed.left, ...(failed.exitCode === SUCCEEDED ? [] : [`last line: ${failed.told}`])].join("\n    ")}
  run again: ${same ? "ends as 0 did" : [again.exitCode, ...again.left].join("\n    ")}`);
    }
  } finally {
    console.log(`Putting ${folder} back`);
    restore();
    forget();
  }
}

export function main(args: string[], shell: Shell): number {
  const parsed = readArgs(
    {},
    ({ positionals: [, action, ...rest] }) =>
      (action === "deploy" && rest.length === 0) || (action === "update" && rest.length === 1),
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [given, ...command] = parsed.positionals;
  const folder = resolve(given);
  try {
    if (!existsSync(cloneFolder(folder)))
      throw new Error(`${folder} has no clone: run rehearse.ts start first`);
    tryEach(shell, folder, command);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、動いているコマンドが止まった後に、元の状態に戻してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.on("SIGHUP", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
