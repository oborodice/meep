// GitHub の API を gh で読む口。読めなかったものを「問題なし」と取り違えないよう、答えか、読めなかった理由のどちらかを返す。
// 送る値を渡さないため、gh はいつも GET で呼ぶ(設定は変えられない)
import { failureText } from "../../working-rules/scripts/failure.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";

export type Answer<T> = { value: T } | { problem: string };

function read<T>(shell: Shell, args: string[], parse: (output: string) => T): Answer<T> {
  try {
    return { value: parse(shell.read("gh", ["api", ...args])) };
  } catch (error) {
    // gh は、理由をエラーの出力の最後の行に出す(その前の行は、動かしたコマンド)
    return { problem: failureText(error).trimEnd().split("\n").at(-1) ?? "" };
  }
}

// 中身のない答え(204)は、null にする
export function readApi<T>(shell: Shell, path: string): Answer<T> {
  return read(shell, [path], (output) => JSON.parse(output || "null") as T);
}

// 何ページにもなる一覧を、終わりまで読む
export function readWholeList<T>(shell: Shell, path: string): Answer<T[]> {
  return read(shell, ["--paginate", "--slurp", path], (output) =>
    (JSON.parse(output) as T[][]).flat(),
  );
}
