// ファイルの読み方と、コードとテストの見分け方
import { readFileSync } from "node:fs";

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

export const ENDINGS = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs", "svelte"];

// コードのファイルか。大きさを測れるもの(JavaScript・TypeScript・Svelte)だけで、型だけのもの(.d.ts)は入らない
export const isCode = (path: string): boolean =>
  ENDINGS.some((ending) => path.endsWith(`.${ending}`)) && !/\.d\.[cm]?ts$/.test(path);

// テストのファイル(a.test.ts、a.spec.js 等)
export const isTestFile = (path: string): boolean => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path);

// テストと、テストだけが使うファイル(test/ 等の下)
export const isTest = (path: string): boolean =>
  isTestFile(path) || /(^|\/)(?:tests?|__tests__)\//.test(path);
