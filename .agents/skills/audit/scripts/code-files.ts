// 監査のスクリプトが読むコード: リポジトリの .ts と .svelte。テストも入る
import { readFileSync } from "node:fs";
import type { Shell } from "../../../../scripts/shell.ts";

export type ReadFile = (path: string) => string;
export const readSource: ReadFile = (path) => readFileSync(path, "utf8");

// リポジトリの一番上からの道のり。まだコミットしていないものも入り、型だけのもの(.d.ts)は入らない
export function codeFiles(shell: Shell): string[] {
  const options = ["--cached", "--others", "--exclude-standard", "--deduplicate"];
  const listed = shell.read("git", ["ls-files", ...options, "*.ts", "*.svelte"]);
  const files = listed.split("\n").filter((path) => path !== "" && !path.endsWith(".d.ts"));
  if (files.length === 0) throw new Error("git lists no *.ts or *.svelte here");
  return files;
}

// テストと、テストだけが使うファイル(test/ の下)
export const isTest = (path: string): boolean => /\.test\.ts$|(^|\/)test\//.test(path);
