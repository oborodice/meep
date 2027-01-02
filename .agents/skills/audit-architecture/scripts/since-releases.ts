// 出した版ごとに、約束したもの(外部用の API・マイグレーション・端末に残る名前)が、今のコミットでどう変わったかを並べる。
// よいかどうかは決めない(スキル criteria の architecture の「What was promised」)
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { SETTINGS_FILE } from "../../working-rules/scripts/read-settings.ts";
import { readSettings, type Settings } from "../../working-rules/scripts/settings.ts";
import { fromProject } from "../../working-rules/scripts/project.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit-architecture/scripts/since-releases.ts
For each released version (the tags v…), prints what the last commit changes in the API's description, which
of the released migrations it rewrites or adds to, and the names that devices keep and the database's version
that only one of the two has. Compares what ${SETTINGS_FILE} names, and says what it left out. Reads only.`;

// テストと、設定のファイル(名前を持つ)は除く
const LEFT_OUT = [
  "*.test.*",
  "*.spec.*",
  "test/*",
  "*/test/*",
  "tests/*",
  "*/tests/*",
  "*/__tests__/*",
  SETTINGS_FILE,
].map((path) => `:(exclude)${path}`);

type Yaml = string | number | boolean | null | Yaml[] | { [key: string]: Yaml };

// 中身を「道のり: 値」に分ける。名前か場所で見分けられる並び(パラメータ)はその名前で、値だけの並び(required 等)は値で指す。
// 空の並びと空の中身も、それだけで意味がある(security: [] は、トークンが要らない)ため、1つの値として残す
function flatten(value: Yaml, path = ""): Map<string, string> {
  if (value !== null && typeof value === "object" && Object.keys(value).length === 0)
    return new Map([[path, JSON.stringify(value)]]);
  if (Array.isArray(value)) {
    return new Map(
      value.flatMap((item, i) => {
        if (item === null || typeof item !== "object") return [[`${path}[${item}]`, "listed"]];
        const name = !Array.isArray(item) && typeof item.name === "string" ? item.name : i;
        return [...flatten(item, `${path}[${name}]`)];
      }),
    );
  }
  if (value === null || typeof value !== "object") return new Map([[path, String(value)]]);
  return new Map(
    Object.entries(value).flatMap(([key, inner]) => [...flatten(inner, `${path}/${key}`)]),
  );
}

const readerOf = (file: string): { parse(text: string): unknown } =>
  file.endsWith(".json") ? JSON : fromProject("yaml");

function specChanges(before: string, after: string, file: string): string[] {
  const { parse } = readerOf(file);
  const [old, now] = [flatten(parse(before) as Yaml), flatten(parse(after) as Yaml)];
  return [...new Set([...old.keys(), ...now.keys()])].flatMap((path) => {
    const [from, to] = [old.get(path), now.get(path)];
    if (from === to) return [];
    if (to === undefined) return [`removed ${path}: ${from}`];
    if (from === undefined) return [`added ${path}: ${to}`];
    return [`changed ${path}: ${from} -> ${to}`];
  });
}

// commit の、動かす所と共有のフォルダ(設定になければ、どこでも)にある、pattern に合う文字。1つもなければ、空
function textsAt(shell: Shell, commit: string, pattern: string, folders: string[]): string[] {
  const args = ["grep", "--no-color", "-hoE", pattern, commit, "--", ...folders, ...LEFT_OUT];
  const { succeeded, output } = shell.attempt("git", args);
  if (!succeeded && output !== "") throw new Error(output.trimEnd());
  return output.split("\n").filter(Boolean);
}

// 引用符で囲んだ、start で始まる名前(Cookie・データベース・localStorage・ロック・チャネルの名前)
const namesLike = (start: string): string => `["'\`]${start}[^"'\`]*["'\`]`;

// pattern に合う文字のうち、tag か今の、どちらかだけにあるもの
function textChanges(
  shell: Shell,
  tag: string,
  pattern: string,
  { runtimes, shared }: Settings,
): string[] {
  const folders = runtimes ? [...runtimes, ...(shared ? [shared] : [])] : [];
  const [old, now] = [tag, "HEAD"].map(
    (commit) => new Set(textsAt(shell, commit, pattern, folders)),
  );
  if (old.size + now.size === 0) return [`nothing matches ${pattern}, then or now`];
  return [
    ...[...old].filter((name) => !now.has(name)).map((name) => `only in ${tag}: ${name}`),
    ...[...now].filter((name) => !old.has(name)).map((name) => `only now: ${name}`),
  ];
}

const STATUS: Record<string, string> = { A: "added", D: "removed", M: "rewritten" };

function migrationChanges(shell: Shell, tag: string, migrations: string): string[] {
  const args = ["diff", "--name-status", "--no-renames", tag, "HEAD", "--", migrations];
  const changes = shell.read("git", args);
  // 消えたファイルは、差分のほうに出る
  if (changes === "" && shell.read("git", ["ls-files", "--", migrations]) === "")
    return [`no file matches ${migrations}, then or now`];
  return changes
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"))
    .map(([status, path]) => `${STATUS[status] ?? status} ${path}`);
}

// API の仕様の変わり方。tag に、まだなかったこともある
function apiChanges(shell: Shell, tag: string, path: string): string[] {
  const now = shell.read("git", ["show", `HEAD:${path}`]);
  const { succeeded, output } = shell.attempt("git", ["show", `${tag}:${path}`]);
  return succeeded ? specChanges(output, now, path) : [`not there in ${tag}`];
}

function printChanges(shell: Shell, settings: Settings): void {
  const tags = shell.read("git", ["tag", "--list", "v*", "--sort=version:refname"]);
  if (tags === "")
    throw new Error(
      "No release tags (v…) here. If the project has releases, run `git fetch --tags origin` first",
    );
  const { apiDescription, migrations, keptNames, databaseVersion } = settings;
  // 見出しと、設定にあるときだけ比べられるもの
  const parts: [title: string, compare: ((tag: string) => string[]) | undefined][] = [
    [
      apiDescription ?? "API (apiDescription)",
      apiDescription ? (tag) => apiChanges(shell, tag, apiDescription) : undefined,
    ],
    [
      migrations ? "Migrations" : "Migrations (migrations)",
      migrations ? (tag) => migrationChanges(shell, tag, migrations) : undefined,
    ],
    [
      keptNames ? "Names on devices" : "Names on devices (keptNames)",
      keptNames ? (tag) => textChanges(shell, tag, namesLike(keptNames), settings) : undefined,
    ],
    [
      databaseVersion ?? "Database version (databaseVersion)",
      databaseVersion
        ? (tag) => textChanges(shell, tag, `${databaseVersion}(: [A-Za-z]+)? = [0-9]+`, settings)
        : undefined,
    ],
  ];
  const leftOut = parts.filter(([, compare]) => !compare).map(([title]) => title);
  if (leftOut.length === parts.length)
    throw new Error(`Nothing to compare: ${SETTINGS_FILE} names none of ${leftOut.join(", ")}`);
  // 読むパッケージがなければ、何も出さずに止まる
  if (apiDescription) readerOf(apiDescription);
  if (leftOut.length > 0)
    console.log(`Left out, since ${SETTINGS_FILE} doesn't name it: ${leftOut.join(", ")}`);
  for (const tag of tags.split("\n")) {
    console.log(`\n# Since ${tag}`);
    for (const [title, compare] of parts) {
      if (!compare) continue;
      const lines = compare(tag);
      console.log(`\n## ${title}\n`);
      for (const line of lines.length > 0 ? lines : ["(no change)"]) console.log(line);
    }
  }
}

export function main(args: string[], shell: Shell, settings = readSettings): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    printChanges(shell, settings());
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
