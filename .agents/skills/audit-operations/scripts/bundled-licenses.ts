// 配るビルドに中身が入ったパッケージと、licenses.txt に載っているものを比べる。
// 何が入ったかは、パッケージの一覧からは分からないため、ソースマップ付きでビルドして調べる
import { mkdtempSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { withWorktree } from "../../working-rules/scripts/worktree.ts";

const USAGE = `usage: node <skills>/audit-operations/scripts/bundled-licenses.ts
Builds the last commit in a temporary worktree, with the packages installed here, and compares the packages
whose code is in the output with the sections of licenses.txt.`;

const OUTPUT = ".cloudflare/output/v1/workers/default";

// 出力のどの部分(画面・Service Worker・Worker)に、どのパッケージの中身が入ったか
function bundledPackages(output: string): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const maps = readdirSync(output, { recursive: true, encoding: "utf8" }).filter((path) =>
    path.endsWith(".map"),
  );
  for (const path of maps) {
    const { sources } = JSON.parse(readFileSync(join(output, path), "utf8")) as {
      sources: string[];
    };
    const part = path.startsWith("bundle/") ? "Worker" : path.endsWith("sw.js.map") ? "SW" : "app";
    for (const source of sources) {
      // 別のパッケージの中に入ったものは、内側の名前
      const name = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(source)?.[1];
      if (name) found.set(name, (found.get(name) ?? new Set()).add(part));
    }
  }
  return found;
}

// licenses.txt の、パッケージの名前ごとの、見出しに書いたライセンスと、文の長さ
// (同じ名前の違う版は、文の短い方。vite/licenses.ts が出す形)
function sectionsOf(text: string): Map<string, { license: string; length: number }> {
  const sections = new Map<string, { license: string; length: number }>();
  const headings = [...text.matchAll(/^## (\S+) \d\S* \((.+)\)$/gm)];
  headings.forEach((heading, i) => {
    const [line, name, license] = heading as unknown as [string, string, string];
    const body = text.slice(heading.index + line.length, headings[i + 1]?.index).trim();
    const length = Math.min(body.length, sections.get(name)?.length ?? Infinity);
    sections.set(name, { license, length });
  });
  return sections;
}

function compare(dir: string): void {
  const output = join(dir, OUTPUT);
  const bundled = bundledPackages(output);
  if (bundled.size === 0) throw new Error(`No source map in ${output} names a package`);
  const sections = sectionsOf(readFileSync(join(output, "assets/licenses.txt"), "utf8"));
  const listed = (name: string) => {
    const section = sections.get(name);
    return section ? `${section.license}, ${section.length || "NO TEXT"}` : "NOT IN licenses.txt";
  };
  console.log("In the output (part: license, length of its text in licenses.txt)");
  for (const [name, parts] of [...bundled].toSorted(([a], [b]) => a.localeCompare(b))) {
    console.log(`  ${name} (${[...parts].toSorted().join(", ")}: ${listed(name)})`);
  }
  // CSS にはソースマップが付かないため、読み込む行から、名前だけを出す
  const css = readFileSync(join(dir, "src/app.css"), "utf8");
  const packageOf = (path: string) => /^(?:@[^/]+\/)?[^/]+/.exec(path)![0];
  const styles = [...css.matchAll(/^@(?:import|plugin) ["']([^"'.][^"']*)["']/gm)].map(([, path]) =>
    packageOf(path),
  );
  console.log("Brought in by src/app.css");
  for (const name of new Set(styles)) {
    console.log(`  ${name}: ${listed(name)}`);
  }
  const others = [...sections].filter(([name]) => !bundled.has(name) && !styles.includes(name));
  // ビルドの道具が足すコード(vite の先読み等)には、ソースマップが付かない
  console.log(
    "In licenses.txt, not found through source maps (code that a build tool adds has none)",
  );
  console.log(`  ${others.map(([name]) => name).join(", ") || "none"}`);
}

export function main(
  args: string[],
  shell: Shell,
  makeTemp = () => mkdtempSync(join(tmpdir(), "bundled-licenses-")),
): number {
  const parsed = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
    const dir = makeTemp();
    withWorktree(shell, top, "HEAD", dir, () => {
      symlinkSync(join(top, "node_modules"), join(dir, "node_modules"));
      shell.read("npx", ["vite", "build", "--sourcemap"], dir);
      compare(dir);
    });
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
