// フォルダとファイルが何を読み込むかを並べる。よいかどうかは決めない(.agents/skills/criteria/**/architecture.md の「Which part depends on which」と「Where code sits」)
import { dirname } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import {
  codeFiles,
  isTest,
  readSource,
  type ReadFile,
} from "../../audit/scripts/code/code-files.ts";
import { exportsOf, readImports, type Import } from "../../audit/scripts/code/imports.ts";

const USAGE = `usage: node <skills>/audit-architecture/scripts/dependencies.ts
Prints, from the imports of the code that isn't a test: what each folder imports, which files import
each other in a circle, which packages each runtime uses, who uses what shared/ exports, which files
only one folder imports, and which files, exports and packages no code imports.`;

const RUNTIMES = ["src", "sw", "worker"];

// 並べるときのまとまり: src/lib/ と .agents/skills/ は機能・スキルごと、ほかは2段目まで。直下のファイルは、その親のまとまり
function folderOf(path: string): string {
  const parts = path.split("/").slice(0, -1);
  const depth = /^(src\/lib|\.agents\/skills)(\/|$)/.test(path) ? 3 : 2;
  return parts.slice(0, depth).join("/") || ".";
}
const runtimeOf = (path: string): string => (path.includes("/") ? path.split("/")[0] : ".");

const unique = (values: readonly string[]): string[] => [...new Set(values)].sort();

function groupBy<T>(items: readonly T[], key: (item: T) => string): [string, T[]][] {
  return [...Map.groupBy(items, key)].sort(([a], [b]) => (a < b ? -1 : 1));
}

function section(title: string, lines: readonly string[]): void {
  console.log(`\n## ${title}\n`);
  for (const line of lines.length > 0 ? lines : ["(none)"]) console.log(line);
}

function folderLines(imports: readonly Import[]): string[] {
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

function sharedLines(
  files: readonly string[],
  imports: readonly Import[],
  readFile: ReadFile,
): string[] {
  return files
    .filter((path) => path.startsWith("shared/"))
    .flatMap((path) => [
      path,
      ...exportsOf(path, readFile).map((name) => {
        const users = unique(usersOf(imports, path, name).map(runtimeOf));
        return `  ${name}: ${users.join(", ") || "no file"}`;
      }),
    ]);
}

// 読み込むファイルが、どれも1つのほかのまとまりの中にあるもの。親のフォルダ(入口)からだけのものは、ふつうなので除く
function oneFolderLines(files: readonly string[], imports: readonly Import[]): string[] {
  return files.flatMap((path) => {
    const users = unique(
      imports.filter(({ file }) => file === path).map(({ from }) => folderOf(from)),
    );
    const [user] = users;
    const elsewhere = user !== "." && !`${folderOf(path)}/`.startsWith(`${user}/`);
    return users.length === 1 && elsewhere ? [`${path}: ${user}`] : [];
  });
}

// 直接動かすスクリプト。main は、テストが呼ぶために外に出す(docs/CODE.md)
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

function printDependencies(shell: Shell, readFile: ReadFile): void {
  const every = codeFiles(shell);
  const files = every.filter((path) => !isTest(path));
  const all = readImports(every, readFile);
  const imports = all.filter(({ from }) => !isTest(from));
  const importedPackages = new Set(all.map((entry) => entry.package));
  const { dependencies, devDependencies } = JSON.parse(readFile("package.json")) as Record<
    string,
    Record<string, string>
  >;
  const listed = Object.keys({ ...dependencies, ...devDependencies });
  const inRuntimes = files.filter((path) => [...RUNTIMES, "shared"].includes(runtimeOf(path)));

  section("What each folder imports from others", folderLines(imports));
  section("Files that import each other in a circle", circles(imports));
  section(
    "Folders with a single file",
    groupBy(files, dirname)
      .filter(([dir, inside]) => dir !== "." && inside.length === 1)
      .map(([, [path]]) => path),
  );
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
  section("Who uses what shared/ exports", sharedLines(files, imports, readFile));
  section("Files that only one other folder imports", oneFolderLines(inRuntimes, imports));
  const unused = unusedLines(files, all, readFile);
  section("Files that no code imports", unused.files);
  section("Exports that no other code imports", unused.names);
  section(
    "Code that imports from a test/ folder",
    imports.flatMap(({ from, file }) =>
      file !== undefined && isTest(file) ? [`${from} -> ${file}`] : [],
    ),
  );
}

export function main(args: string[], shell: Shell, readFile = readSource): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    printDependencies(shell, readFile);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
