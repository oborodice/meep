// スクリプトが、GitHub のこのリポジトリの一覧(issue、コメント等)を読む口
import type { Shell } from "./shell.ts";

// path は repos/{owner}/{repo}/ より後。最後のページまで読む。
// filter は、1件ずつオブジェクトを出す jq の式。gh は、それを1行の JSON で出す
export function readList<T>(shell: Shell, path: string, filter: string): T[] {
  return shell
    .read("gh", ["api", `repos/{owner}/{repo}/${path}`, "--paginate", "--jq", filter])
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
