// import に書いた行き先が、リポジトリのどのファイルかを決める
import { posix } from "node:path";
import { type ReadFile, readIfThere } from "../../../working-rules/scripts/files.ts";

// 別の名前(#shared/*、@/*)と、それが指す道のり。* は、どちらにも1つまで
interface Alias {
  name: string;
  targets: string[];
}

// コメントと、終わりの「,」のある JSON(tsconfig.json)。文字列の中の // や /* は残す
function parseWithComments(text: string): unknown {
  const keep = (_: string, string?: string) => string ?? "";
  const bare = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[^]*?\*\//g, keep);
  return JSON.parse(bare.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, keep));
}

// package.json の imports と、TypeScript の paths。読めないファイル(extends の先等)の分は、ない
function readAliases(readFile: ReadFile): Alias[] {
  const read = <T>(path: string) => {
    const text = readIfThere(readFile, path);
    return (text ? parseWithComments(text) : {}) as T;
  };
  const { imports = {} } = read<{ imports?: Record<string, unknown> }>("package.json");
  const { compilerOptions: { baseUrl, paths = {} } = {} } = read<{
    compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
  }>("tsconfig.json");
  return [
    // 動かす所ごとに分けた行き先(オブジェクト)は、どれになるかを決められない
    ...Object.entries(imports).flatMap(([name, target]) =>
      typeof target === "string" && target.startsWith("./") ? [{ name, targets: [target] }] : [],
    ),
    ...Object.entries(paths).map(([name, targets]) => ({
      name,
      targets: targets.map((target) => posix.join(baseUrl ?? ".", target)),
    })),
    // paths より後に試す
    ...(baseUrl === undefined ? [] : [{ name: "*", targets: [posix.join(baseUrl, "*")] }]),
  ];
}

// specifier が name に合えば、その行き先。合わなければ、空
function targetsOf({ name, targets }: Alias, specifier: string): string[] {
  // # で始まる名前は、package.json の imports だけが決める
  if (specifier.startsWith("#") && !name.startsWith("#")) return [];
  const [start = "", end] = name.split("*");
  if (end === undefined) return specifier === name ? targets : [];
  const fits =
    specifier.length >= name.length - 1 && specifier.startsWith(start) && specifier.endsWith(end);
  const middle = specifier.slice(start.length, specifier.length - end.length);
  return fits ? targets.map((target) => target.replace("*", () => middle)) : [];
}

const ENDINGS = [".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs"];

// 拡張子は、省くことも(.ts、フォルダの index.ts)、書くこともある。TypeScript のファイルを、できあがりの .js で書くこともある
const spellings = (path: string): string[] => [
  path,
  ...ENDINGS.map((ending) => path + ending),
  ...ENDINGS.map((ending) => posix.join(path, `index${ending}`)),
  path.replace(/js(x?)$/, "ts$1"),
  path.replace(/\.js$/, ".tsx"),
];

// from にある specifier の行き先。パッケージなら undefined
export type ImportedPath = (from: string, specifier: string) => string | undefined;

// files にないファイルを指す相対の道のりと # で始まる名前は、書いてある道のりのまま返す
export function importedPathIn(files: ReadonlySet<string>, readFile: ReadFile): ImportedPath {
  const aliases = readAliases(readFile);
  return (from, specifier) => {
    const isRelative = specifier.startsWith(".");
    const targets = isRelative
      ? [posix.join(posix.dirname(from), specifier).replace(/(?<=.)\/$/, "")]
      : aliases.flatMap((alias) => targetsOf(alias, specifier)).map(posix.normalize);
    const found = targets.flatMap(spellings).find((path) => files.has(path));
    return found ?? (isRelative || specifier.startsWith("#") ? targets[0] : undefined);
  };
}
