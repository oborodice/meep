// スクリプトが、GitHub のこのリポジトリに書き込む口(PR、コメント等)
import type { Shell } from "./shell.ts";

// path は repos/{owner}/{repo}/ より後。fields は、gh api に渡す、送る値(-f、-F)と方法(-X)。書き込んだものの場所を返す。
// 断られたわけの細かいところを、gh はエラーの出力ではなくふつうの出力に書くため、両方を載せて投げる
export function sendToGitHub(shell: Shell, path: string, fields: string[]): string {
  const sent = ["api", `repos/{owner}/{repo}/${path}`, ...fields, "--jq", ".html_url"];
  const { succeeded, output } = shell.attempt("gh", sent);
  if (!succeeded) throw new Error(`GitHub didn't take what was sent to ${path}:\n${output.trim()}`);
  return output.trim();
}
