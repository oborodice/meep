// 足す前のパッケージについて、基準 architecture の A70〜A72 の条件で調べる値を出す
// 合うかどうかは決めない: 値からは分からない条件もあり、読んで判断する
import { existsSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { DAY_MS } from "#shared/time";
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = [
  "usage: node scripts/package-facts.ts <name>",
  "  <name>: of a package on npm, without a version, such as idb or @types/node",
].join("\n");

// npm view は、名前のほかに、版の付いた名前、フォルダ、URL 等も受け取り、空なら undefined という名前のパッケージを返す。
// それらの答えは、ここで読む形と違うか、別のパッケージのものになり、
// 版の付いた名前では、入れるときの指定に版が2つ並ぶ。字は、npm が名前に許すもの(大文字は、古い名前にある)
const PACKAGE_NAME = /^(@[\w.-]+\/)?\w[\w.-]*$/;

// npm view --json が返すうち、ここで読むもの
export interface Manifest {
  name: string;
  version: string;
  time?: Record<string, string>;
  deprecated?: string;
  license?: string;
  type?: string;
  module?: string;
  exports?: unknown;
  types?: string;
  typings?: string;
  scripts?: Record<string, string>;
  repository?: string | { url?: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  engines?: Record<string, string>;
}

export function repositoryUrl(p: Manifest): string {
  return typeof p.repository === "string" ? p.repository : (p.repository?.url ?? "");
}

// names の順に、値のあるものだけを「名前: 値」で並べる
function listed(values: Record<string, string> = {}, names = Object.keys(values)): string {
  return names
    .filter((name) => values[name])
    .map((name) => `${name}: ${values[name]}`)
    .join("; ");
}

// 一緒に入れて使うパッケージと、その版の範囲。なくても動くものには印を付ける
function peers(p: Manifest): string {
  const ranges = Object.entries(p.peerDependencies ?? {}).map(([name, range]) => [
    name,
    p.peerDependenciesMeta?.[name]?.optional ? `${range} (optional)` : range,
  ]);
  return listed(Object.fromEntries(ranges));
}

// 名前と値の組。値がないものは "-"
export function packageFacts(p: Manifest): [string, string][] {
  const exportsText = JSON.stringify(p.exports ?? {});
  // 型は、types か typings に書くか、exports の中で条件 "types" として書く
  const types = p.types ?? p.typings ?? (exportsText.includes('"types"') ? "(in exports)" : "");
  const typesPackage = "@types/" + p.name.replace(/^@(.*)\//, "$1__");
  // ES modules は、type が module か、module で入口を示すか、exports の中で条件 "import" として書く
  const esModule =
    p.type === "module" || p.module !== undefined || exportsText.includes('"import"');
  const facts: [string, string | undefined][] = [
    ["version", p.version],
    ["released", p.time?.[p.version]?.slice(0, 10)],
    ["deprecated", p.deprecated],
    ["license", p.license],
    ["ES module", esModule ? "yes" : "no"],
    ["types", types || `none (look for ${typesPackage})`],
    ["peers", peers(p)],
    ["engines", listed(p.engines)],
    ["install scripts", listed(p.scripts, ["preinstall", "install", "postinstall"])],
    ["repository", repositoryUrl(p)],
  ];
  return facts.map(([label, value]) => [label, value || "-"]);
}

// npm view <name>@<range> license --json の答えから、ライセンスを取る。範囲に合う版が複数あると、
// 版ごとの配列が返るので、最後 (いちばん新しい版) を取る。答えがなければ "-"
export function latestLicense(answer: string): string {
  const found: string | string[] | null = JSON.parse(answer || "null");
  return (Array.isArray(found) ? found.at(-1) : found) || "-";
}

// Dependabot が npm の新しい版を出してから PR にするまで待つ日数 (.github/dependabot.yml の cooldown)。
// 書いてなければ、ファイルがないとき(中身は空)も、A72 の言う1週間
export function cooldownDays(dependabotYaml: string): number {
  const config = (parse(dependabotYaml) ?? {}) as {
    updates?: { "package-ecosystem"?: string; cooldown?: { "default-days"?: number } }[];
  };
  const npm = config.updates?.find((u) => u["package-ecosystem"] === "npm");
  return npm?.cooldown?.["default-days"] ?? 7;
}

// 出てから days 日が過ぎた版のうち、いちばん新しい版 (x.y.z の数で比べる)。プレリリース (1.0.0-beta など) は除く
export function newestPastCooldown(
  time: Record<string, string>,
  days: number,
  now: Date,
): string | undefined {
  const parts = (v: string) => v.split(".").map(Number);
  const newer = (a: string, b: string) => {
    const [x, y] = [parts(a), parts(b)];
    const i = x.findIndex((n, k) => n !== y[k]);
    return i !== -1 && (x[i] ?? 0) > (y[i] ?? 0);
  };
  let best: string | undefined;
  for (const [version, released] of Object.entries(time)) {
    // time には、版のほかに created と modified がある
    if (!/^\d+\.\d+\.\d+$/.test(version)) continue;
    if (now.getTime() - Date.parse(released) < days * DAY_MS) continue;
    if (best === undefined || newer(version, best)) best = version;
  }
  return best;
}

// GitHub の置き場所の「持ち主/名前」。GitHub でなければ undefined。
// package.json では、URL のほかに、短く github:持ち主/名前 や 持ち主/名前 とも書ける
export function githubRepo(url: string): string | undefined {
  const pattern = /^(?:.*github\.com[/:]|github:)?([^/:#]+\/[^/#]+?)(?:\.git)?(?:#.*)?$/;
  return url.match(pattern)?.[1];
}

function printFacts(shell: Shell, name: string, dependabot: URL): void {
  // 答えがなくても(見つからない、GitHub に入れない)、ほかの値は出す
  const tryRead = (cmd: string, args: string[]) => {
    try {
      return shell.read(cmd, args);
    } catch {
      return "";
    }
  };

  const p = JSON.parse(shell.read("npm", ["view", name, "--json"])) as Manifest;
  for (const [label, value] of packageFacts(p)) console.log(label.padEnd(16) + value);
  const days = cooldownDays(existsSync(dependabot) ? readFileSync(dependabot, "utf8") : "");
  const install = newestPastCooldown(p.time ?? {}, days, new Date());
  const released = install ? p.time?.[install]?.slice(0, 10) : undefined;
  console.log(
    "to install      " +
      (install ? `${name}@${install} (released ${released}; cooldown ${days} days)` : "-"),
  );

  console.log("dependencies    (direct, with their licenses)");
  const deps = Object.entries(p.dependencies ?? {});
  if (deps.length === 0) console.log("  -");
  for (const [dep, range] of deps) {
    const license = latestLicense(tryRead("npm", ["view", `${dep}@${range}`, "license", "--json"]));
    console.log(`  ${dep}@${range} ${license}`);
  }

  // GitHub にあれば、最後に push された日と、issue が最後に動いた日 (手入れされているかの目安)
  const repo = githubRepo(repositoryUrl(p));
  if (repo) {
    const day = (path: string, query: string) =>
      tryRead("gh", ["api", path, "-q", query]).slice(0, 10) || "-";
    console.log("last push       " + day(`repos/${repo}`, ".pushed_at"));
    console.log(
      "last issue      " +
        day(`repos/${repo}/issues?state=all&sort=updated&per_page=1`, '.[0].updated_at // "-"'),
    );
  }
}

// 終わりの番号を返す。dependabot: 待つ日数を書いたファイル(なくてもよい)
export function main(
  args: string[],
  shell: Shell,
  dependabot = new URL("../.github/dependabot.yml", import.meta.url),
): number {
  const read = readArgs(
    {},
    ({ positionals: [name = "", ...rest] }) => rest.length === 0 && PACKAGE_NAME.test(name),
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  const { positionals } = read;
  try {
    printFacts(shell, positionals[0], dependabot);
    return 0;
  } catch (error) {
    // 見つからないパッケージは、npm view のエラーの出力に理由が載る
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
