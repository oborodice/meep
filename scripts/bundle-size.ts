// アプリをビルドして、ブラウザに届く JS と CSS の大きさ (gzip) を出す。上限とは比べない:
// 変更の前と後で流して比べる(ファイル名の違いで、数バイトは揺れる)。<ref> を渡すと、その版を一時的な worktree でビルドする
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = "usage: node scripts/bundle-size.ts [<ref>]";
const MEASURED = /\.(js|mjs|css|wasm)$/;
const NOT_COUNTED = /(^|\/)sw\.m?js$|\.wasm$/;
// ビルドの出力ではない、大きなフォルダ
const DEPENDENCIES = "node_modules";

// dir の下のファイルを、名前の順に(dir からの道のりで)。skip という名前のフォルダには入らない
function filesUnder(dir: string, skip?: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== skip)
    .flatMap((entry) =>
      entry.isDirectory()
        ? filesUnder(join(dir, entry.name), skip).map((path) => join(entry.name, path))
        : [entry.name],
    )
    .sort();
}

// 出力先はビルドの道具が決めるので、since より後に書かれた Service Worker から探す
export function findOutput(dir: string, since: number): string {
  const sw = filesUnder(dir, DEPENDENCIES).find(
    (path) => /(^|\/)sw\.js$/.test(path) && statSync(join(dir, path)).mtimeMs >= since,
  );
  if (!sw) throw new Error("no sw.js from this build");
  return join(dir, dirname(sw));
}

// out の中の JS と CSS を gzip した大きさと、その合計。Service Worker と WebAssembly は、合計に入れずに別に出す
export function sizes(out: string): string {
  const line = (bytes: number, text: string) => `${String(bytes).padStart(8)}  ${text}`;
  const counted: string[] = [];
  const other: string[] = [];
  let total = 0;
  for (const file of filesUnder(out).filter((path) => MEASURED.test(path))) {
    const bytes = gzipSync(readFileSync(join(out, file)), { level: 9 }).length;
    if (NOT_COUNTED.test(file)) {
      other.push(line(bytes, file));
    } else {
      counted.push(line(bytes, file));
      total += bytes;
    }
  }
  return [
    ...counted,
    line(total, "total of the JS and CSS above (bytes, gzip)"),
    "not counted (Service Worker, WebAssembly):",
    ...other,
  ].join("\n");
}

function build(shell: Shell, dir: string): string {
  const since = Date.now();
  shell.read("npm", ["run", "-s", "build"], dir);
  return sizes(findOutput(dir, since));
}

// ref がなければ、今の中身をその場でビルドする
export function bundleSize(
  shell: Shell,
  ref?: string,
  makeTemp = () => mkdtempSync(join(tmpdir(), "bundle-size-")),
): string {
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  if (ref === undefined) return build(shell, top);
  // origin/main などの古い写しを測らないよう、先に取り寄せる
  shell.read("git", ["-C", top, "fetch", "-q"]);
  const tmp = makeTemp();
  try {
    shell.read("git", ["-C", top, "worktree", "add", "-q", "--detach", tmp, ref]);
  } catch (error) {
    // worktree にならなかったフォルダは、worktree remove では消せない
    rmSync(tmp, { recursive: true, force: true });
    throw error;
  }
  try {
    if (!shell.succeeds("cp", ["-cR", join(top, "node_modules"), join(tmp, "node_modules")])) {
      shell.read("npm", ["ci", "--silent"], tmp);
    }
    return build(shell, tmp);
  } finally {
    shell.read("git", ["-C", top, "worktree", "remove", "--force", tmp]);
  }
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell, makeTemp?: () => string): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length <= 1, args);
  if ("help" in read) return showUsage(USAGE, read);
  const { positionals } = read;
  try {
    console.log(bundleSize(shell, positionals[0], makeTemp));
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
