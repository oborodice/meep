// デプロイするのと同じビルドを、自分でホストする人のフォルダに似せた一時的な worktree で作り、出力に何が入ったかを並べる
// (スキル criteria の security の 13.3.1・13.4)。今のビルドも、手元の秘密の値も、使わず、変えない
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { readSettings, SETTINGS_FILE } from "../../working-rules/scripts/settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { withWorktree } from "../../working-rules/scripts/temporary-worktree.ts";

// 設定にないときの、ビルドの出力
const DEFAULT_OUTPUT = "dist";
// 秘密の値の書き方の見本。終わりを除いた名前と、それに .production を付けた名前のファイルに、値を置く
const EXAMPLES = [".dev.vars.example", ".env.example"];

const USAGE = `usage: node <skills>/audit-security/scripts/build-contents.ts <folder>
Builds the last commit with npm run build, in a temporary worktree whose secret files hold made-up values,
and copies the output to <folder>/output, replacing it.
Lists every file, and marks source maps, tests and files that hold one of those values.
The output is the folder that buildOutput in ${SETTINGS_FILE} names, or else ${DEFAULT_OUTPUT}/. The names
of the secrets come from ${EXAMPLES.join(" or ")}.`;

interface Secret {
  // どのファイルの、どの値か
  label: string;
  value: string;
}

// 出力の中で見つけられる、ほかにない値を、秘密の値のファイルに置く
function writeSecrets(dir: string): Secret[] {
  const found = EXAMPLES.find((path) => existsSync(join(dir, path)));
  if (found === undefined) {
    console.log(`Left out: looking for secrets, since there is no ${EXAMPLES.join(" or ")}`);
    return [];
  }
  const example = readFileSync(join(dir, found), "utf8");
  const real = found.replace(/\.example$/, "");
  // Vite は、どのプロジェクトでも .env を読む
  return [...new Set([real, `${real}.production`, ".env"])].flatMap((file) => {
    const secrets: Secret[] = [];
    const text = example.replace(/^(\w+)=.*$/gm, (_, name: string) => {
      const value = `audit${file}-${name}`;
      secrets.push({ label: `${name} of ${file}`, value });
      return `${name}='${value}'`;
    });
    if (secrets.length === 0) throw new Error(`${found} names no secret`);
    writeFileSync(join(dir, file), text);
    return secrets;
  });
}

function hasBuild(dir: string): boolean {
  const file = join(dir, "package.json");
  if (!existsSync(file)) return false;
  const { scripts } = JSON.parse(readFileSync(file, "utf8")) as { scripts?: { build?: string } };
  return scripts?.build !== undefined;
}

// 最後のコミットを、一時的なフォルダでビルドし、出力を output に写す。置いた秘密の値を返す
function buildInto(output: string, built: string, shell: Shell, makeTemp: () => string): Secret[] {
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  const dir = makeTemp();
  return withWorktree(shell, top, "HEAD", dir, () => {
    if (!hasBuild(dir)) throw new Error('package.json has no script "build" to run');
    // 終わるまで何も出ず、止まったように見えるため、先に言う。CPU 2つの Linux で、npm のキャッシュがないときに、
    // 入れるのに39秒、ビルドに8秒だった(2026-12-24)。ほかの担当も動いていると、数分になる
    console.error(
      "Installing the packages and building: about a minute, or several on a busy machine",
    );
    // install のスクリプト(コミットの前の処理)は、ビルドには要らない
    if (existsSync(join(dir, "package-lock.json")))
      shell.read("npm", ["ci", "--loglevel=error", "--ignore-scripts"], dir);
    else console.error("Building without installing packages: there is no package-lock.json");
    const secrets = writeSecrets(dir);
    shell.read("npm", ["run", "build"], dir);
    shell.read("rm", ["-rf", output]);
    shell.read("mkdir", ["-p", dirname(output)]);
    shell.read("cp", ["-R", join(dir, built), output]);
    return secrets;
  });
}

function marksOf(path: string, contents: Buffer, secrets: Secret[]): string[] {
  const marks: string[] = [];
  if (path.endsWith(".map")) marks.push("source map");
  else if (contents.includes("sourceMappingURL=")) marks.push("names a source map");
  if (/\.test\./.test(path)) marks.push("test");
  for (const { label, value } of secrets) {
    if (contents.includes(value)) marks.push(`HOLDS ${label}`);
  }
  return marks;
}

function printContents(output: string, secrets: Secret[]): void {
  const files = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  if (files.length === 0) throw new Error(`${output} is empty`);
  console.log(output);
  for (const file of files) {
    const path = relative(output, file);
    const contents = readFileSync(file);
    const marks = marksOf(path, contents, secrets).map((mark) => ` [${mark}]`);
    console.log(`  ${path} (${contents.length} bytes)${marks.join("")}`);
  }
}

// 終わりの番号を返す
export function main(
  args: string[],
  shell: Shell,
  makeTemp = () => mkdtempSync(join(tmpdir(), "build-contents-")),
  settings = readSettings,
): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in read) return showUsage(USAGE, read);
  const output = join(resolve(read.positionals[0]), "output");
  try {
    const { buildOutput = DEFAULT_OUTPUT } = settings();
    const secrets = buildInto(output, buildOutput, shell, makeTemp);
    printContents(output, secrets);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、動いているコマンドが止まった後に worktree を消してから終わる
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
