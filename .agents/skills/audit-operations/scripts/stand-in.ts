// rehearse.ts が PATH の先頭に置く、git・npm・mise・cf の代わり。動いたコマンドを書き残し、決めたコマンドを失敗させる。
// cf は、本物の Cloudflare には何もしない: D1 は手元のものに当て、デプロイは made-up-api.ts に向けて動かす
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit-operations/scripts/stand-in.ts <folder> <command> <argument>…
Called by the commands that rehearse.ts puts in <folder>/bin; don't call it yourself.`;

const MADE_UP_API = join(import.meta.dirname, "made-up-api.ts");

// 起こすこと。コマンドの行の初めの部分で、どのコマンドかを決める
export const FAIL_ENV = "REHEARSAL_FAIL";
export const FAIL_AFTER_ENV = "REHEARSAL_FAIL_AFTER";
export const SKIP_ENV = "REHEARSAL_SKIP";
export const ANSWER_NO_ENV = "REHEARSAL_ANSWER_NO";
// 当てはまるコマンドのうち、何番目だけに起こすか。なければ、どれにも起こす
export const NTH_ENV = "REHEARSAL_NTH";
// 起こしたことを、動いたコマンドの記録に残す行の初め
export const MADE_TO = "  <- ";
// 手元の D1 の ID(cloudflare.config.ts の LOCAL_D1_ID)。本物の cf には、いつもこれを渡し、置き場所で D1 を分ける
const LOCAL_D1_ID = "00000000-0000-4000-8000-000000000001";
// その版が node_modules に入れた、本物の cf
export const REAL_CF = "node_modules/cf/bin/cf";
// 本物の cf に渡す環境変数。何かの手違いで外につなごうとしても、止まる(止められないものは this-machine-only.ts)
export const CF_ENV = {
  // 引用符は、場所に空白があっても読めるように
  NODE_OPTIONS: `--require ${JSON.stringify(join(import.meta.dirname, "this-machine-only.ts"))}`,
  // 使われ方の記録を送らせない
  DO_NOT_TRACK: "1",
  // このコンピュータで動くプロキシを通って、外に出ないように
  HTTP_PROXY: "",
  HTTPS_PROXY: "",
  http_proxy: "",
  https_proxy: "",
};

// 本物のアカウントの代わりに、できたものを覚える
export interface Account {
  // Worker・D1・R2 の名前
  workers: string[];
  databases: string[];
  buckets: string[];
  // デプロイした版のコミット
  deployed: string | null;
  // デプロイした回数。最後のデプロイの ID を決める
  deployments: number;
  // Worker を最後に変えたもの。api にすると、本物の cf deploy が、上書きしてよいかを聞く
  lastDeployedFrom: "wrangler" | "api";
}
const accountFile = (folder: string) => join(folder, "account.json");
// リポジトリの写し。どのコマンドも、ここで動く
export const cloneFolder = (folder: string) => join(folder, "clone");
// D1 1つの中身を置く場所
export const stateFolder = (folder: string, database: string) => join(folder, "account", database);
export const commandsFile = (folder: string) => join(folder, "commands.txt");

export function readAccount(folder: string): Account {
  const empty: Account = {
    workers: [],
    databases: [],
    buckets: [],
    deployed: null,
    deployments: 0,
    lastDeployedFrom: "wrangler",
  };
  if (!existsSync(accountFile(folder))) return empty;
  return { ...empty, ...JSON.parse(readFileSync(accountFile(folder), "utf8")) };
}

export const writeAccount = (folder: string, account: Account) =>
  writeFileSync(accountFile(folder), JSON.stringify(account));

// 本物の cf か、それを動かす made-up-api.ts を動かす。cf が中で呼ぶ git 等は、代わりを通さない(動いたコマンドの記録に混ざるため)
function runWithRealCommands(folder: string, args: string[], shell: Shell): boolean {
  const path = (process.env.PATH ?? "").split(":").filter((dir) => dir !== join(folder, "bin"));
  const env = Object.entries({ ...CF_ENV, PATH: path.join(":") });
  return shell.run("env", [
    ...env.map(([name, value]) => `${name}=${value}`),
    process.execPath,
    ...args,
  ]);
}

// sh に渡す1行の中で、1つの引数として読ませる
export const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;

// 動かすコマンドの問いに、No と答えるシェル。cf は、端末でないか CI なら聞かずに進むか止まるため、script コマンドで端末につなぐ。
// 問いの前に打った n は答えにならないため、コマンドが終わるまで打ち続ける
function answeringNo(shell: Shell): Shell {
  const inTerminal = (line: string) =>
    process.platform === "darwin"
      ? `script -q /dev/null sh -c ${quoted(line)}`
      : `script -qec ${quoted(line)} /dev/null`;
  return {
    ...shell,
    run: (command, args) => {
      const line = ["env", "CI=false", command, ...args].map(quoted).join(" ");
      return shell.run("sh", [
        "-c",
        `while sleep 0.2 && printf n; do :; done | ${inTerminal(line)}`,
      ]);
    },
  };
}

// 代わりのアカウントでの D1 の ID。できた順に振る
export const idOf = (index: number) => `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;

// 最後のデプロイの ID。デプロイのたびに変わる
const deploymentIdOf = ({ deployments }: Account) =>
  `00000000-0000-4000-b000-${String(deployments).padStart(12, "0")}`;

function cf(folder: string, args: string[], shell: Shell): boolean {
  const account = readAccount(folder);
  const command = args.join(" ");
  if (command.startsWith("d1 list --name ")) {
    const databases = account.databases.map((name, i) => ({ uuid: idOf(i), name }));
    console.log(JSON.stringify(databases.filter(({ name }) => name.includes(args[3]))));
    return true;
  }
  if (command.startsWith("workers deployments list --worker ")) {
    // 本物と同じ番号で断る
    if (!account.workers.includes(args[4]!))
      throw new Error('{"error":{"errors":[{"code":10007}]}}');
    console.log(JSON.stringify({ deployments: [{ id: deploymentIdOf(account) }] }));
    return true;
  }
  if (/^d1 migrations (apply|list) /.test(command)) {
    const database = account.databases.find((_, i) => idOf(i) === args[3]);
    if (!database) throw new Error(`No D1 database has the ID ${args[3]}`);
    const local = ["--local", "--persist-to", stateFolder(folder, database)];
    const migrate = [...args.slice(0, 3), LOCAL_D1_ID, ...args.slice(4), ...local];
    return runWithRealCommands(folder, [REAL_CF, ...migrate], shell);
  }
  if (args[0] === "deploy") {
    return runWithRealCommands(folder, [MADE_UP_API, folder, ...args], shell);
  }
  // 知らないコマンドを本物に渡さない
  throw new Error(`The stand-in for cf doesn't know: cf ${command}`);
}

// real は、本物のコマンドの場所(mise と cf では、名前だけ)
function act(folder: string, real: string, args: string[], shell: Shell): boolean {
  const name = basename(real);
  if (name === "cf") return cf(folder, args, shell);
  if (name === "mise") {
    // 入れたことにする(手元の Node.js で動かす)
    if (args[0] !== "exec") return true;
    const [command, ...rest] = args.slice(args.indexOf("--") + 1);
    return shell.run(command ?? "", rest);
  }
  if (name === "npm" && args[0] === "ci") {
    // install のスクリプト(コミットの前の処理と、v0.2.0 まではテストの Chromium)は要らない
    const succeeded = shell.run(real, [...args, "--ignore-scripts"]);
    // npm run は node_modules/.bin を先に探すため、ここの cf も代わりにする。
    // 途中で落ちても、本物が入っているかもしれないため、替える
    const installed = join(cloneFolder(folder), "node_modules/.bin/cf");
    rmSync(installed, { force: true });
    if (existsSync(dirname(installed))) copyFileSync(join(folder, "bin/cf"), installed);
    return succeeded;
  }
  return shell.run(real, args);
}

const ranBefore = (folder: string, start: string) =>
  readFileSync(commandsFile(folder), "utf8")
    .split("\n")
    .filter((line) => line.startsWith(start)).length;

// 動いたコマンドの記録に、1行足す
const record = (folder: string, text: string) => appendFileSync(commandsFile(folder), `${text}\n`);

type Env = Record<string, string | undefined>;

// line のコマンドに起こすことを、環境変数の名前で返す
function chosenFor(line: string, folder: string, env: Env): Set<string> {
  const isChosen = (name: string) => {
    const start = env[name];
    if (start === undefined || !line.startsWith(start)) return false;
    return env[NTH_ENV] === undefined || Number(env[NTH_ENV]) === ranBefore(folder, start) + 1;
  };
  return new Set([FAIL_ENV, FAIL_AFTER_ENV, SKIP_ENV, ANSWER_NO_ENV].filter(isChosen));
}

export function main(
  [folder, real, ...args]: string[],
  shell: Shell,
  env: Env = process.env,
): number {
  if (folder === undefined || real === undefined) return showUsage(USAGE, { help: false });
  const line = [basename(real), ...args].join(" ");
  // 何番目かは、今回を書き残す前に数える
  const chosen = chosenFor(line, folder, env);
  record(folder, line);
  try {
    if (chosen.has(FAIL_ENV)) {
      record(folder, `${MADE_TO}made to fail`);
      console.error(`(made to fail) ${line}`);
      return 1;
    }
    if (chosen.has(SKIP_ENV)) {
      record(folder, `${MADE_TO}skipped, as if it had gone well`);
      return 0;
    }
    const answersNo = chosen.has(ANSWER_NO_ENV);
    if (answersNo) record(folder, `${MADE_TO}run in a terminal, with No to whatever it asked`);
    const succeeded = act(folder, real, args, answersNo ? answeringNo(shell) : shell);
    if (chosen.has(FAIL_AFTER_ENV)) {
      record(folder, `${MADE_TO}done, but made to look failed`);
      console.error(`(made to fail after it was done) ${line}`);
      return 1;
    }
    return succeeded ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
