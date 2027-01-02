// スクリプトが、GitHub のこのリポジトリの一覧(issue、コメント等)を読む口と、答えを待つ上限
import type { Shell } from "./shell.ts";

// --paginate は、全部のページを合わせてこの時間になる。一番長い一覧(このリポジトリの issue の全部、1,151件の12ページ)で
// 10秒だったため(2027-01-02)、遅い通信でも切らないよう、その6倍にする
export const GITHUB_TIME_LIMIT_MS = 60_000;

// GitHub がつないだまま答えないと、gh はいつまでも終わらない。失敗したら読み直すスクリプトは、これを通して読み、待つのも失敗とする
export const withTimeLimit = (shell: Shell): Shell => ({
  ...shell,
  read: (command, args, cwd) => shell.read(command, args, cwd, GITHUB_TIME_LIMIT_MS),
  attempt: (command, args, cwd) => shell.attempt(command, args, cwd, GITHUB_TIME_LIMIT_MS),
});

// path は repos/{owner}/{repo}/ より後。最後のページまで読む。
// filter は、1件ずつオブジェクトを出す jq の式。gh は、それを1行の JSON で出す
export function readList<T>(shell: Shell, path: string, filter: string): T[] {
  return shell
    .read("gh", ["api", `repos/{owner}/{repo}/${path}`, "--paginate", "--jq", filter])
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
