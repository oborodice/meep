// ビルドしたものが使う CSS・JavaScript・HTML を、約束した一番古いブラウザと比べる
// (使い方と、分からないことは ../SKILL.md)
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { findOutput } from "../../../../scripts/bundle-size.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { codeFiles, isTest } from "../../audit/scripts/code/code-files.ts";
import { firstFew, printList } from "../../audit/scripts/print-list.ts";
import { fetchCompatData, oldestBrowsers } from "./compat-data.ts";
import { lacksInCss, lacksInScript, type Kind, type Lack } from "./used-features.ts";

// 2026-12-17 の版。回ごとに違う答えにならないように、決めておく
const DATA_VERSION = "8.1.14";
const REQUIREMENTS = "docs/INSTALL.md";

const USAGE = `usage: node <skills>/audit-usability/scripts/old-browsers.ts <folder> [--data <version>]
Lists what the built app uses that the oldest browsers promised in ${REQUIREMENTS} lack, with
the version that brings it. Build the app before.
Fetches MDN's compatibility data (about 20 MB) into <folder>: version ${DATA_VERSION}, unless --data names another.`;

type ReadFile = (path: string) => string;

const TITLES: Record<Kind, string> = {
  selector: "Selectors: an older browser drops the whole rule, with the selectors beside them",
  "at-rule": "At-rules: an older browser drops what is inside",
  declaration:
    "Properties, values and selectors in :is() and :where(): an older browser drops only that",
  script: "JavaScript, by name",
  markup: "HTML attributes",
};

// 同じものは1つにまとめ、使っている所の数と、初めの1つを添える
function printLacks(lacks: Lack[]): void {
  for (const [kind, title] of Object.entries(TITLES)) {
    const groups = Map.groupBy(
      lacks.filter((lack) => lack.kind === kind),
      ({ what }) => what,
    );
    const lines = [...groups].map(([what, same]) => {
      const places = same.map(({ where }) => where);
      return `${what} [${same[0].browsers.join(", ")}] ${firstFew(places, 1)}`;
    });
    printList(title, lines.sort());
  }
}

interface Source {
  path: string;
  text: string;
}

// ビルドした CSS と JavaScript の中身
function readBuild(paths: string[], readFile: ReadFile) {
  const textsOf = (extension: string) =>
    paths.filter((path) => path.endsWith(extension)).map(readFile);
  const styles = textsOf(".css");
  if (styles.length === 0) throw new Error("The build holds no CSS");
  return { styles, scripts: textsOf(".js") };
}

const readSources = (shell: Shell, readFile: ReadFile): Source[] =>
  codeFiles(shell)
    .filter((path) => /^(src|shared|sw)\//.test(path) && !isTest(path))
    .map((path) => ({ path, text: readFile(path) }));

// 多くのファイルにあっても、初めの所が分かればよい
const SHOWN_PLACES = 3;

// 使っている所に、必ず書いてあるもの
function written({ what, where: name }: Lack): RegExp[] {
  if (what.startsWith("event ")) return [new RegExp(`["'\`]${name}["'\`]`)];
  const word = new RegExp(`\\b${name}\\b`);
  // .share({ files }) は、.share と files の両方
  const member = /^\.\w+/.exec(what)?.[0];
  return member === undefined ? [word] : [new RegExp(`\\${member}\\b`), word];
}

// 使っている、自分たちのファイル。なければ、パッケージの中だけ
function placesOf(lack: Lack, sources: Source[]): string {
  const signs = written(lack);
  const places = sources
    .filter(({ text }) => signs.every((sign) => sign.test(text)))
    .map(({ path }) => path);
  return places.length > 0 ? firstFew(places, SHOWN_PLACES) : "(only in packages)";
}

// アプリが、自分の物にも付けている名前か(sync()、layer: 等)。ブラウザのものと、名前だけでは見分けられない
function isOwnName({ what, where: name }: Lack, sources: Source[]): boolean {
  const declared = new RegExp(
    `(function|const|let|get|async|readonly) ${name}\\b|^\\s*${name}(\\?:|: [^,]*;|\\()`,
    "m",
  );
  return what === `.${name}` && sources.some(({ text }) => declared.test(text));
}

// 1つの名前は、いくつのファイルに分かれていても、1度だけにする
const onceEach = (lacks: Lack[]): Lack[] => [
  ...new Map(lacks.map((lack) => [lack.what, lack])).values(),
];

function printOwnNames(lacks: Lack[]): void {
  const names = lacks.map(({ what, browsers }) => `${what} [${browsers.join(", ")}]`).sort();
  console.log(
    `Names that the app gives to things of its own as well: ${names.join("; ") || "none"}`,
  );
}

export function main(
  args: string[],
  shell: Shell,
  readFile: ReadFile = (path) => readFileSync(path, "utf8"),
  listOutput = () => {
    const output = findOutput(".", 0);
    return readdirSync(output, { recursive: true, encoding: "utf8" }).map((path) =>
      join(output, path),
    );
  },
): number {
  const read = readArgs(
    { data: { type: "string", default: DATA_VERSION } },
    ({ positionals }) => positionals.length === 1,
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const oldest = oldestBrowsers(readFile(REQUIREMENTS));
    const { styles, scripts } = readBuild(listOutput(), readFile);
    const folder = resolve(read.positionals[0]);
    const data = fetchCompatData(shell, folder, read.values.data, readFile);
    const sources = readSources(shell, readFile);

    const inStyles = styles.map((css) => lacksInCss(css, data, oldest));
    const inScripts = onceEach(scripts.flatMap((script) => lacksInScript(script, data, oldest)));
    const { own = [], builtIn = [] } = Object.groupBy(inScripts, (lack) =>
      isOwnName(lack, sources) ? "own" : "builtIn",
    );

    const promised = Object.entries(oldest).map((browser) => browser.join(" "));
    console.log(`Compared with ${promised.join(", ")}`);
    printLacks([
      ...inStyles.flatMap(({ lacks }) => lacks),
      ...builtIn.map((lack) => ({ ...lack, where: placesOf(lack, sources) })),
    ]);
    printOwnNames(own);
    const unknown = new Set(inStyles.flatMap(({ unknown }) => unknown));
    console.log(`CSS properties that the data doesn't know: ${[...unknown].join(", ") || "none"}`);
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
