// 監査のスクリプトが読むコード: リポジトリの JavaScript・TypeScript・Svelte。テストも入る
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import type { Shell } from "../../../working-rules/scripts/shell.ts";

export type ReadFile = (path: string) => string;
export const readSource: ReadFile = (path) => readFileSync(path, "utf8");

// ファイルがなければ undefined
export function readIfThere(readFile: ReadFile, path: string): string | undefined {
  try {
    return readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

const ENDINGS = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "svelte"];

// コードのファイルか。大きさを測れるもの(JavaScript・TypeScript・Svelte)だけで、型だけのもの(.d.ts)は入らない
export const isCode = (path: string): boolean =>
  ENDINGS.some((ending) => path.endsWith(`.${ending}`)) && !/\.d\.[cm]?ts$/.test(path);

// リポジトリの一番上からの道のり。まだコミットしていないものも入る
export function codeFiles(shell: Shell): string[] {
  const options = ["--cached", "--others", "--exclude-standard", "--deduplicate"];
  const patterns = ENDINGS.map((ending) => `*.${ending}`);
  const files = shell.read("git", ["ls-files", ...options, ...patterns]).split("\n");
  const code = files.filter(isCode);
  if (code.length === 0) throw new Error("git lists no JavaScript, TypeScript or Svelte here");
  return code;
}

// テストのファイル(a.test.ts、a.spec.js 等)
export const isTestFile = (path: string): boolean => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path);

// テストと、テストだけが使うファイル(test/ 等の下)
export const isTest = (path: string): boolean =>
  isTestFile(path) || /(^|\/)(?:tests?|__tests__)\//.test(path);

export interface Folder {
  path: string;
  files: number;
}

// フォルダは、直接あるコードのファイルがこれより多ければ、大きいとする。main(2026-12)のアプリでは、21個のうち7つ。
// 機能ごとのフォルダの半分は4〜7個なので、これを超えるフォルダは、2つの仕事を持てる大きさになる。
// マージ済みの PR の新しいほうから200のうち、どれかのフォルダが挙がるのは30(アプリのものは12)
export const MAX_FOLDER_FILES = 10;

// コードのファイルが直接あるフォルダと、その数。テストは入らない: テストのファイルは確かめるファイルと一緒に動き、
// test/ の道具の置き場所は、使うテストで決まる
export function foldersOf(paths: readonly string[]): Folder[] {
  const files = paths.filter((path) => isCode(path) && !isTest(path));
  return [...Map.groupBy(files, posix.dirname)].map(([path, inside]) => ({
    path,
    files: inside.length,
  }));
}

// package.json に並ぶパッケージの名前。package.json がなければ、空
export function listedPackages(readFile: ReadFile): string[] {
  const text = readIfThere(readFile, "package.json") ?? "{}";
  const { dependencies, devDependencies } = JSON.parse(text) as Record<string, object | undefined>;
  return Object.keys({ ...dependencies, ...devDependencies });
}

export interface CodeFile {
  path: string;
  source: string;
}

export const readCode = (shell: Shell, readFile: ReadFile): CodeFile[] =>
  codeFiles(shell).map((path) => ({ path, source: readFile(path) }));

// CommonJS(module.exports = …)で外に出すファイルを挙げる文。その名前は追わないので、何もなかったことにしない。なければ、空
export function commonJsNote(files: readonly CodeFile[]): string[] {
  const assigned = /\bmodule\.exports\b[.\w]*\s*=(?!=)|\bexports\.\w+\s*=(?!=)/;
  const found = files.filter(({ path, source }) => /\.c?jsx?$/.test(path) && assigned.test(source));
  const names = found.map(({ path }) => path).join(", ");
  return names === ""
    ? []
    : [`(left out: the exports in CommonJS, and their parameters, of ${names})`];
}

// offset の文字がある行の番号(1から数える)
export const lineAt = (source: string, offset: number): number =>
  source.slice(0, offset).split("\n").length;
