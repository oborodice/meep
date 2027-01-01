// 出した版ごとに、約束したもの(外部用の API・マイグレーション・端末に残る名前)が、今のコミットでどう変わったかを並べる。
// よいかどうかは決めない(.agents/skills/criteria/**/architecture.md の「What was promised」)
import { parse } from "yaml";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit-architecture/scripts/since-releases.ts
For each released version (the tags v…), prints what the last commit changes in openapi.yml, which of
the released migrations it rewrites or adds to, and the names beginning with "meep" and the
DB_VERSION that only one of the two has. Reads only.`;

// 端末に名前を残すコード
const RUNTIMES = ["src", "sw", "shared", "worker"];
const NOT_TESTS = [":(exclude)*.test.ts", ":(exclude)*/test/*"];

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

function specChanges(before: string, after: string): string[] {
  const [old, now] = [flatten(parse(before) as Yaml), flatten(parse(after) as Yaml)];
  return [...new Set([...old.keys(), ...now.keys()])].flatMap((path) => {
    const [from, to] = [old.get(path), now.get(path)];
    if (from === to) return [];
    if (to === undefined) return [`removed ${path}: ${from}`];
    if (from === undefined) return [`added ${path}: ${to}`];
    return [`changed ${path}: ${from} -> ${to}`];
  });
}

// commit にある、pattern に合う文字
function textsAt(shell: Shell, commit: string, pattern: string): string[] {
  const args = ["grep", "--no-color", "-hoE", pattern, commit, "--", ...RUNTIMES, ...NOT_TESTS];
  return shell.read("git", args).split("\n");
}

// 引用符で囲んだ、meep で始まる文字(Cookie・データベース・localStorage・ロック・チャネルの名前)と、データベースの版
const NAMES = [`["'\`]meep[^"'\`]*["'\`]`, "DB_VERSION = [0-9]+"];

function nameChanges(shell: Shell, tag: string): string[] {
  const [old, now] = [tag, "HEAD"].map(
    (commit) => new Set(NAMES.flatMap((pattern) => textsAt(shell, commit, pattern))),
  );
  return [
    ...[...old].filter((name) => !now.has(name)).map((name) => `only in ${tag}: ${name}`),
    ...[...now].filter((name) => !old.has(name)).map((name) => `only now: ${name}`),
  ];
}

const STATUS: Record<string, string> = { A: "added", D: "removed", M: "rewritten" };

function migrationChanges(shell: Shell, tag: string): string[] {
  const args = ["diff", "--name-status", "--no-renames", tag, "HEAD", "--", "migrations/*.sql"];
  return shell
    .read("git", args)
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"))
    .map(([status, path]) => `${STATUS[status] ?? status} ${path}`);
}

function printChanges(shell: Shell): void {
  const tags = shell.read("git", ["tag", "--list", "v*", "--sort=version:refname"]);
  if (tags === "") throw new Error("No release tags here: run `git fetch --tags origin` first");
  const spec = (commit: string) => shell.read("git", ["show", `${commit}:openapi.yml`]);
  for (const tag of tags.split("\n")) {
    console.log(`\n# Since ${tag}`);
    for (const [title, lines] of [
      ["openapi.yml", specChanges(spec(tag), spec("HEAD"))],
      ["Migrations", migrationChanges(shell, tag)],
      ["Names and DB_VERSION", nameChanges(shell, tag)],
    ] as const) {
      console.log(`\n## ${title}\n`);
      for (const line of lines.length > 0 ? lines : ["(no change)"]) console.log(line);
    }
  }
}

export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    printChanges(shell);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
