// フォルダとファイルが何を読み込むかを並べる。よいかどうかは決めない(スキル criteria の architecture の「Which part depends on which」と「Where code sits」)
import { dirname } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import {
  readSettings,
  type Settings,
  SETTINGS_FILE,
} from "../../working-rules/scripts/settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  commonJsNote,
  isTest,
  listedPackages,
  readCode,
  readSource,
  type ReadFile,
} from "../../audit/scripts/code/code-files.ts";
import { needParser } from "../../audit/scripts/code/parser.ts";
import { exportsOf, readImports, type Import } from "../../audit/scripts/code/imports.ts";
import { readable } from "../../audit/scripts/code/tree.ts";

const USAGE = `usage: node <skills>/audit-architecture/scripts/dependencies.ts
Prints, from the imports of the code that isn't a test: what each folder imports, which files import
each other in a circle, which packages each runtime uses, who uses what the shared folder exports,
which files only one folder imports, and which files, exports and packages no code imports. The runtimes,
the shared folder and the features are those that ${SETTINGS_FILE} names.`;

// 並べるときのまとまり: features のフォルダの中は、その下のフォルダごと、ほかは2段目まで。直下のファイルは、その親のまとまり
type FolderOf = (path: string) => string;
const folderOfIn =
  ({ features = [] }: Settings): FolderOf =>
  (path) => {
    const parts = path.split("/").slice(0, -1);
    const within = features.find((feature) => path.startsWith(`${feature}/`));
    const depth = Math.max(2, within === undefined ? 0 : within.split("/").length + 1);
    return parts.slice(0, depth).join("/") || ".";
  };
const runtimeOf = (path: string): string => (path.includes("/") ? path.split("/")[0] : ".");

const unique = (values: readonly string[]): string[] => [...new Set(values)].sort();

function groupBy<T>(items: readonly T[], key: (item: T) => string): [string, T[]][] {
  return [...Map.groupBy(items, key)].sort(([a], [b]) => (a < b ? -1 : 1));
}

function section(title: string, lines: readonly string[]): void {
  console.log(`\n## ${title}\n`);
  for (const line of lines.length > 0 ? lines : ["(none)"]) console.log(line);
}

function folderLines(imports: readonly Import[], folderOf: FolderOf): string[] {
  const across = imports.flatMap(({ from, file, types }) =>
    file !== undefined && folderOf(from) !== folderOf(file) ? [{ from, file, types }] : [],
  );
  return groupBy(across, ({ from }) => folderOf(from)).flatMap(([folder, outgoing]) => [
    folder,
    ...groupBy(outgoing, ({ file }) => folderOf(file)).map(([target, edges]) => {
      const typesOnly = edges.every(({ types }) => types) ? " (types only)" : "";
      return `  -> ${target}${typesOnly}: ${unique(edges.map(({ file }) => file)).join(", ")}`;
    }),
  ]);
}

// 輪になって読み込み合うファイル(型だけの import は、動かすときには消えるため除く)。
// どのファイルについても、そこから自分に戻る一番短い道を探し、同じ輪は1度だけ出す
function circles(imports: readonly Import[]): string[] {
  const next = new Map<string, string[]>();
  for (const { from, file, types } of imports)
    if (file !== undefined && !types) next.set(from, [...(next.get(from) ?? []), file]);
  const found = new Map<string, string>();
  for (const start of next.keys()) {
    const paths = [[start]];
    const seen = new Set<string>();
    for (const path of paths) {
      const targets = next.get(path.at(-1)!) ?? [];
      if (targets.includes(start)) {
        const key = unique(path).join();
        if (!found.has(key)) found.set(key, [...path, start].join(" -> "));
        break;
      }
      for (const target of targets) {
        if (seen.has(target)) continue;
        seen.add(target);
        paths.push([...path, target]);
      }
    }
  }
  return [...found.values()];
}

function packageLines(imports: readonly Import[]): string[] {
  const used = imports.flatMap(({ from, package: name, types }) =>
    name === undefined ? [] : [{ from, name, types }],
  );
  return groupBy(used, ({ from }) => runtimeOf(from)).map(([runtime, uses]) => {
    const names = groupBy(uses, ({ name }) => name).map(
      ([name, all]) => name + (all.every(({ types }) => types) ? " (types only)" : ""),
    );
    return `${runtime}: ${names.join(", ")}`;
  });
}

// path の name を読み込むファイル
const usersOf = (imports: readonly Import[], path: string, name: string): string[] =>
  imports
    .filter(({ file, names }) => file === path && (names.includes(name) || names.includes("*")))
    .map(({ from }) => from);

// shared は、共有のフォルダ
function sharedLines(
  shared: string,
  files: readonly string[],
  imports: readonly Import[],
  readFile: ReadFile,
): string[] {
  return files
    .filter((path) => path.startsWith(`${shared}/`))
    .flatMap((path) => [
      path,
      ...exportsOf(path, readFile).map((name) => {
        const users = unique(usersOf(imports, path, name).map(runtimeOf));
        return `  ${name}: ${users.join(", ") || "no file"}`;
      }),
    ]);
}

// 読み込むファイルが、どれも1つのほかのまとまりの中にあるもの。親のフォルダ(入口)からだけのものは、ふつうなので除く
function oneFolderLines(
  files: readonly string[],
  imports: readonly Import[],
  folderOf: FolderOf,
): string[] {
  return files.flatMap((path) => {
    const users = unique(
      imports.filter(({ file }) => file === path).map(({ from }) => folderOf(from)),
    );
    const [user] = users;
    const elsewhere = user !== "." && !`${folderOf(path)}/`.startsWith(`${user}/`);
    return users.length === 1 && elsewhere ? [`${path}: ${user}`] : [];
  });
}

// 直接動かすスクリプト。main は、テストが呼ぶために外に出す
const isCommand = (path: string, readFile: ReadFile): boolean =>
  readFile(path).includes("if (import.meta.main)");

// テストのほかは、どこも読み込まないファイルと、外に出す名前。all は、テストのものも入った import
function unusedLines(
  files: readonly string[],
  all: readonly Import[],
  readFile: ReadFile,
): Record<"files" | "names", string[]> {
  const usedBy = (users: string[]) => (users.length > 0 ? "only tests" : "no file");
  const unusedFiles = files.filter(
    (path) =>
      !isCommand(path, readFile) && all.every(({ from, file }) => file !== path || isTest(from)),
  );
  const names = files
    .filter((path) => !unusedFiles.includes(path))
    .flatMap((path) =>
      exportsOf(path, readFile)
        .filter((name) => name !== "main" || !isCommand(path, readFile))
        .map((name) => ({ path, name, users: usersOf(all, path, name) })),
    );
  return {
    files: unusedFiles.map(
      (path) =>
        `${path}: ${usedBy(all.filter(({ file }) => file === path).map(({ from }) => from))}`,
    ),
    names: names
      .filter(({ users }) => users.every(isTest))
      .map(({ path, name, users }) => `${path} ${name}: ${usedBy(users)}`),
  };
}

// all は、テストのものも入った import、listed は、package.json に並ぶもの
function printPackages(
  all: readonly Import[],
  imports: readonly Import[],
  listed: readonly string[],
): void {
  const importedPackages = new Set(all.map((entry) => entry.package));
  section("Packages by runtime", packageLines(imports));
  section(
    "Packages in package.json that no file imports, tests included",
    listed.filter((name) => !importedPackages.has(name)),
  );
  // node:… と cloudflare:… は、動かす環境が持つもの
  section(
    "Packages that a file imports and package.json doesn't list",
    unique(all.flatMap((entry) => entry.package ?? [])).filter(
      (name) => !name.includes(":") && !listed.includes(name),
    ),
  );
}

function printDependencies(shell: Shell, readFile: ReadFile, settings: Settings): void {
  const { runtimes, shared } = settings;
  const folderOf = folderOfIn(settings);
  const code = readable(readCode(shell, readFile));
  const every = code.map(({ path }) => path);
  const files = every.filter((path) => !isTest(path));
  const all = readImports(every, readFile);
  const imports = all.filter(({ from }) => !isTest(from));
  // 名前がなければ、どのフォルダも見る
  const inRuntimes = files.filter(
    (path) => !runtimes || [...runtimes, shared].includes(runtimeOf(path)),
  );

  section("What each folder imports from others", folderLines(imports, folderOf));
  section("Files that import each other in a circle", circles(imports));
  section(
    "Folders with a single file",
    groupBy(files, dirname)
      .filter(([dir, inside]) => dir !== "." && inside.length === 1)
      .map(([, [path]]) => path),
  );
  printPackages(all, imports, listedPackages(readFile));
  section(
    `Who uses what ${shared ? `${shared}/` : "the shared folder"} exports`,
    shared
      ? sharedLines(shared, files, imports, readFile)
      : [`(left out: ${SETTINGS_FILE} names no "shared" folder)`],
  );
  section(
    "Files that only one other folder imports",
    oneFolderLines(inRuntimes, imports, folderOf),
  );
  const unused = unusedLines(files, all, readFile);
  section("Files that no code imports", unused.files);
  section("Exports that no other code imports", [
    ...unused.names,
    ...commonJsNote(code.filter(({ path }) => !isTest(path))),
  ]);
  section(
    "Code that imports from a test/ folder",
    imports.flatMap(({ from, file }) =>
      file !== undefined && isTest(file) ? [`${from} -> ${file}`] : [],
    ),
  );
}

export function main(
  args: string[],
  shell: Shell,
  readFile = readSource,
  settings = readSettings,
): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    needParser();
    printDependencies(shell, readFile, settings());
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
