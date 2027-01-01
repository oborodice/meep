// デプロイするのと同じビルドを、自分でホストする人のフォルダに似せた一時的な worktree で作り、出力に何が入ったかを並べる
// (.agents/skills/criteria/security.md の 13.3.1・13.4)。今のビルドも、手元の秘密の値も、使わず、変えない
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { withWorktree } from "../../working-rules/scripts/worktree.ts";

const USAGE = `usage: node <skills>/audit-security/scripts/build-contents.ts <folder>
Builds the last commit as npm run deploy does, in a temporary worktree whose secret files hold
made-up values, and copies the output to <folder>/output, replacing it.
Lists every file, and marks source maps, tests and files that hold one of those values.`;

// ビルドの出力
const OUTPUT = ".cloudflare/output";
// 秘密の値の書き方の見本と、見本の形で値を置くファイル(vite と cf が読みうるもの)
const EXAMPLE = ".dev.vars.example";
const SECRET_FILES = [".dev.vars", ".dev.vars.production", ".env"];

interface Secret {
  // どのファイルの、どの値か
  label: string;
  value: string;
}

// 出力の中で見つけられる、ほかにない値を、秘密の値のファイルに置く
function writeSecrets(dir: string): Secret[] {
  const example = readFileSync(join(dir, EXAMPLE), "utf8");
  return SECRET_FILES.flatMap((file) => {
    const secrets: Secret[] = [];
    const text = example.replace(/^(\w+)=.*$/gm, (_, name: string) => {
      const value = `audit${file}-${name}`;
      secrets.push({ label: `${name} of ${file}`, value });
      return `${name}='${value}'`;
    });
    if (secrets.length === 0) throw new Error(`${EXAMPLE} names no secret`);
    writeFileSync(join(dir, file), text);
    return secrets;
  });
}

// 最後のコミットを、一時的なフォルダでビルドし、出力を output に写す。置いた秘密の値を返す
function buildInto(output: string, shell: Shell, makeTemp: () => string): Secret[] {
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  const dir = makeTemp();
  // 終わるまで何も出ず、止まったように見えるため、先に言う。CPU 2つの Linux で、npm のキャッシュがないときに、
  // 入れるのに39秒、ビルドに8秒だった(2026-12-24)。ほかの担当も動いていると、数分になる
  console.error(
    "Installing the packages and building: about a minute, or several on a busy machine",
  );
  return withWorktree(shell, top, "HEAD", dir, () => {
    // install のスクリプト(コミットの前の処理)は、ビルドには要らない
    shell.read("npm", ["ci", "--loglevel=error", "--ignore-scripts"], dir);
    const secrets = writeSecrets(dir);
    shell.read("npm", ["run", "build"], dir);
    shell.read("rm", ["-rf", output]);
    shell.read("mkdir", ["-p", dirname(output)]);
    shell.read("cp", ["-R", join(dir, OUTPUT), output]);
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
): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 1, args);
  if ("help" in read) return showUsage(USAGE, read);
  const output = join(resolve(read.positionals[0]), "output");
  try {
    const secrets = buildInto(output, shell, makeTemp);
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
