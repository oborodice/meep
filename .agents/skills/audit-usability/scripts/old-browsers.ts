// ビルドしたものが使う CSS・JavaScript・HTML を、約束した一番古いブラウザと比べる
// (使い方と、分からないことは ../SKILL.md)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { fromProject, NoPackage } from "../../working-rules/scripts/project.ts";
import { SETTINGS_FILE } from "../../working-rules/scripts/read-settings.ts";
import { OWN_SETTINGS, readSettings } from "../../audit/scripts/stack-settings.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { codeFiles } from "../../audit/scripts/code/code-files.ts";
import { isTest } from "../../working-rules/scripts/files.ts";
import { firstFew, printList } from "../../audit/scripts/print-list.ts";
import { type Feature, fetchCompatData, type Oldest, oldestBrowsers } from "./compat-data.ts";
import { lacksInCss, lacksInScript, type Kind, type Lack } from "./used-features.ts";

// 2026-12-17 の版。回ごとに違う答えにならないように、決めておく
const DATA_VERSION = "8.1.14";

const USAGE = `usage: node <skills>/audit-usability/scripts/old-browsers.ts <folder> [--data <version>]
Lists what the built app uses that the oldest browsers promised by the project lack, with
the version that brings it. Build the app before.
Fetches MDN's compatibility data (about 20 MB) into <folder>: version ${DATA_VERSION}, unless --data names another.`;

type ReadFile = (path: string) => string;

const CSS_TITLES = {
  selector: "Selectors: an older browser drops the whole rule, with the selectors beside them",
  "at-rule": "At-rules: an older browser drops what is inside",
  declaration:
    "Properties, values and selectors in :is() and :where(): an older browser drops only that",
};
const SCRIPT_TITLES = {
  script: "JavaScript, by name",
  markup: "HTML attributes",
};

// 同じものは1つにまとめ、使っている所の数と、初めの1つを添える
function printLacks(titles: Partial<Record<Kind, string>>, lacks: Lack[]): void {
  for (const [kind, title] of Object.entries(titles)) {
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

// folders がなければ、どのフォルダのものも
function readSources(shell: Shell, readFile: ReadFile, folders?: string[]): Source[] {
  const isInside = (path: string) =>
    !folders || folders.some((folder) => path.startsWith(`${folder}/`));
  return codeFiles(shell)
    .filter((path) => isInside(path) && !isTest(path))
    .map((path) => ({ path, text: readFile(path) }));
}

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

// CSS を読む svelte がプロジェクトになければ、見なかったと言い、残りに進む。見て0件だったものと違い、undefined を返す
function lacksInStyles(styles: string[], data: Feature, oldest: Oldest) {
  try {
    return styles.map((css) => lacksInCss(css, data, oldest));
  } catch (error) {
    if (!(error instanceof NoPackage)) throw error;
    console.log(`CSS not compared: ${error.message}`);
    return undefined;
  }
}

// 比べるのに要る値。なければ、where(それを書く所)と what(それが何か)を言って止まる
function needed(value: string | undefined, where: string, name: string, what: string): string {
  if (value === undefined) throw new Error(`${where} names no ${name}, ${what}`);
  return value;
}

function filesIn(output: string): string[] {
  if (!existsSync(output)) throw new Error(`No build in ${output}: build the app before`);
  return readdirSync(output, { recursive: true, encoding: "utf8" }).map((path) =>
    join(output, path),
  );
}

export function main(
  args: string[],
  shell: Shell,
  readFile: ReadFile = (path) => readFileSync(path, "utf8"),
  settings = readSettings,
  listFiles = filesIn,
): number {
  const read = readArgs(
    { data: { type: "string", default: DATA_VERSION } },
    ({ positionals }) => positionals.length === 1,
    args,
  );
  if ("help" in read) return showUsage(USAGE, read);
  try {
    const { oldestBrowsers: promise, servedFiles, codeFolders } = settings();
    const document = needed(
      promise,
      OWN_SETTINGS,
      "oldestBrowsers",
      'the document that promises them in lines such as "- Safari 18 or later"',
    );
    const output = needed(
      servedFiles,
      SETTINGS_FILE,
      "servedFiles",
      "the folder of the build that is served",
    );
    const oldest = oldestBrowsers(readFile(document), document);
    const { styles, scripts } = readBuild(listFiles(output), readFile);
    const sources = readSources(shell, readFile, codeFolders);
    // JavaScript を読む typescript がなければ、CSS だけの一覧を出さず、表も取り寄せずに止まる
    fromProject("typescript");
    const folder = resolve(read.positionals[0]);
    const data = fetchCompatData(shell, folder, read.values.data, readFile);

    const inStyles = lacksInStyles(styles, data, oldest);
    const inScripts = onceEach(scripts.flatMap((script) => lacksInScript(script, data, oldest)));

    const promised = Object.entries(oldest).map((browser) => browser.join(" "));
    console.log(`Compared with ${promised.join(", ")}`);
    if (inStyles)
      printLacks(
        CSS_TITLES,
        inStyles.flatMap(({ lacks }) => lacks),
      );
    const { own = [], builtIn = [] } = Object.groupBy(inScripts, (lack) =>
      isOwnName(lack, sources) ? "own" : "builtIn",
    );
    printLacks(
      SCRIPT_TITLES,
      builtIn.map((lack) => ({ ...lack, where: placesOf(lack, sources) })),
    );
    printOwnNames(own);
    if (inStyles) {
      const unknown = new Set(inStyles.flatMap(({ unknown }) => unknown));
      console.log(
        `CSS properties that the data doesn't know: ${[...unknown].join(", ") || "none"}`,
      );
    }
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
