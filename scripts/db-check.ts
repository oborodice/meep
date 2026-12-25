// npm run db:check: テーブルの定義(worker/schema.ts)と migrations/ が合っているか確かめる。
// 見るのは、コミットするもの(git の index)だけ。index を一時的なフォルダに取り出し、そこで drizzle-kit に、
// 足りないマイグレーションを作らせてみる。手元のファイルで作らせると、一部だけをコミットするときに、
// まだ足していないマイグレーションに引きずられ、それを上書きすることもあるため
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = "usage: npm run db:check";

// 定義とマイグレーションが合っているときに、drizzle-kit が出す言葉。
// drizzle-kit は、名前の変更かどうかを聞けずに止まっても、定義を読めなくても、0 で終わる。
// 失敗の言葉を探すと、知らない失敗を通すため、この言葉があるときだけ通す
const UP_TO_DATE = "No schema changes, nothing to migrate";

type Journal = { entries: { tag: string }[] };

// 記録(_journal.json)と、SQL・スナップショットのファイルとの食い違い。
// drizzle-kit は定義をスナップショットと比べるだけで、cf は SQL を当てるだけのため、どちらも気づかない
function mismatchedFiles(migrations: string): string[] {
  const meta = join(migrations, "meta");
  const journal: Journal = JSON.parse(readFileSync(join(meta, "_journal.json"), "utf8"));
  const recorded = journal.entries.flatMap(({ tag }) => [
    `${tag}.sql`,
    `meta/${tag.split("_")[0]}_snapshot.json`,
  ]);
  const present = [
    ...readdirSync(migrations).filter((name) => name.endsWith(".sql")),
    ...readdirSync(meta)
      .filter((name) => name.endsWith("_snapshot.json"))
      .map((name) => `meta/${name}`),
  ];
  return [
    ...recorded.filter((file) => !present.includes(file)).map((file) => `${file} is missing`),
    ...present
      .filter((file) => !recorded.includes(file))
      .map((file) => `${file} is not in meta/_journal.json`),
  ];
}

// dir に取り出して確かめる。合わなければ投げる
function checkIn(shell: Shell, dir: string): void {
  // フックの中では、コミットするものだけの index を、git が環境変数で渡す(git commit <path> 等)
  shell.read("git", ["checkout-index", "--all", `--prefix=${dir}/`]);
  const mismatched = mismatchedFiles(join(dir, "migrations"));
  if (mismatched.length > 0) {
    throw new Error(
      `In migrations/, as staged:\n${mismatched.map((line) => `  ${line}`).join("\n")}`,
    );
  }
  symlinkSync(resolve("node_modules"), join(dir, "node_modules"), "dir");
  // attempt は入力をつながないため、端末から動かしても、drizzle-kit は問いを出して待たずに止まる
  const { succeeded, output } = shell.attempt("drizzle-kit", ["generate"], dir);
  // 起動できない・途中で止められた
  if (!succeeded) throw new Error(`Failed: drizzle-kit generate\n${output}`.trimEnd());
  if (!output.includes(UP_TO_DATE)) {
    throw new Error(
      `${output.trimEnd()}\n\n` +
        "The staged migrations/ don't match the staged worker/schema.ts (drizzle-kit's output is above; it changed no file here).\n" +
        "Run `npm run db:generate` in a terminal, look at the migration it makes, and stage all of its files.",
    );
  }
}

// 終わりの番号を返す
export function main(
  args: string[],
  shell: Shell,
  makeTemp = () => mkdtempSync(join(tmpdir(), "db-check-")),
): number {
  const read = readArgs({}, (parsed) => parsed.positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  const dir = makeTemp();
  try {
    checkIn(shell, dir);
    console.log("The staged migrations/ match the staged worker/schema.ts.");
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  } finally {
    rmSync(dir, { recursive: true });
  }
}

if (import.meta.main) {
  // 途中で止めても(Ctrl-C)、すぐには終わらず、drizzle-kit が止まった後に、取り出したフォルダを消してから終わる。
  // フックの中で Ctrl-C を押すと、lefthook がこのスクリプトの端末を閉じ、SIGHUP も届く
  process.on("SIGINT", () => {});
  process.on("SIGTERM", () => {});
  process.on("SIGHUP", () => {});
  process.exitCode = main(process.argv.slice(2), realShell);
}
