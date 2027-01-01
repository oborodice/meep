// 監査のスクリプトが読むコード: リポジトリの .ts と .svelte。テストも入る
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

// コードのファイルか。大きさを測れるもの(JavaScript・TypeScript・Svelte)だけで、型だけのもの(.d.ts)は入らない
export const isCode = (path: string): boolean => /(?<!\.d)\.[cm]?[jt]sx?$|\.svelte$/.test(path);

// リポジトリの一番上からの道のり。まだコミットしていないものも入る
export function codeFiles(shell: Shell): string[] {
  const options = ["--cached", "--others", "--exclude-standard", "--deduplicate"];
  const listed = shell.read("git", ["ls-files", ...options, "*.ts", "*.svelte"]);
  const files = listed.split("\n").filter(isCode);
  if (files.length === 0) throw new Error("git lists no *.ts or *.svelte here");
  return files;
}

// テストのファイル(a.test.ts、a.spec.js 等)
export const isTestFile = (path: string): boolean => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path);

// テストと、テストだけが使うファイル(test/ の下)
export const isTest = (path: string): boolean => isTestFile(path) || /(^|\/)test\//.test(path);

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

// from にある import の行き先のファイル。files になければ、書いてある道のりのまま返す。パッケージなら undefined
export function importedPath(
  from: string,
  specifier: string,
  files: ReadonlySet<string>,
): string | undefined {
  if (!/^[.#]/.test(specifier)) return undefined;
  const base = specifier.startsWith("#shared/")
    ? specifier.slice(1)
    : posix.join(posix.dirname(from), specifier);
  // 拡張子は、省くことも(.ts、フォルダの index.ts)、書くこともある
  return [base, `${base}.ts`, `${base}/index.ts`].find((path) => files.has(path)) ?? base;
}

export interface CodeFile {
  path: string;
  source: string;
}

export const readCode = (shell: Shell, readFile: ReadFile): CodeFile[] =>
  codeFiles(shell).map((path) => ({ path, source: readFile(path) }));

// offset の文字がある行の番号(1から数える)
export const lineAt = (source: string, offset: number): number =>
  source.slice(0, offset).split("\n").length;
