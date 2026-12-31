// publish.ts が、PR に入るコミット(origin の base から今まで)について確かめること: メッセージの形(records.md)と、
// ファイルの長さ(docs/REVIEWING.md の「File boundaries」)。どちらも、決まりのうち、読まなくても分かる部分。
// base の上に載せ直した後に呼ぶ
import type { Shell } from "../../../../scripts/shell.ts";
import { isCode } from "../../audit/scripts/code/code-files.ts";

// 道具が付ける署名の行(Co-Authored-By: や Claude-Session:)。道具ごとに名前が違うので、形で見分ける。
// - の入らない名前は、説明の書き出し(Note: など)と区別できないので、署名とみなさない
const ATTRIBUTION = /^[a-z]+(?:-[a-z]+)+: \S/i;
// コードのファイル(isCode)の長さの上限。空の行とコメントも数える。テスト(*.test.ts)は長くなってよいので入らず、
// テストの道具(test/ の下)は入る(そのため、両方を除く isTest は使わない)
export const LARGE_LINES = 1_000;

// 題の1行と署名のほかに何か書いてあるコミットがあれば、挙げて止める。
// まとめる前の fixup は、載せ直すとき(rebase.ts)に止まるので、ここには来ない
export function checkMessages(shell: Shell, base: string): void {
  // 署名(gpg)の結果を出す設定(log.showSignature)でも、メッセージだけを読む
  const options = ["--no-show-signature", "-z", "--format=%h %B"];
  const log = shell.read("git", ["log", ...options, `origin/${base}..`]);
  const long = log
    .split("\0")
    .map((commit) => commit.split("\n"))
    // 題のすぐ次の行は、署名でも、git が題の続きとして読む
    .filter(
      ([, second, ...rest]) =>
        second || rest.some((line) => line !== "" && !ATTRIBUTION.test(line)),
    )
    .map(([subject]) => subject);
  if (long.length > 0) {
    throw new Error(
      `nothing was pushed: these commit messages hold more than one subject line, an empty line and attribution lines (Some-Name: text, such as Co-Authored-By):\n${long.join("\n")}\n` +
        "put what a reader needs of the rest in the pull request body, reword the commits " +
        "(with amend!, step 7 of .agents/skills/work-issue/SKILL.md), then run this script again",
    );
  }
}

// 長いファイルごとに、することを伝える文。1つの関心だけを持つかは読まないと分からないので、止めない
export function largeNotice(shell: Shell, base: string): string | undefined {
  const options = ["--no-relative", "--find-renames", "--numstat", "-z"];
  const numstat = shell.read("git", ["diff", ...options, `origin/${base}...HEAD`]);
  // 1つは「足した行 消した行 場所」。名前を変えたファイルでは、場所が「(空) 前の場所 今の場所」になり、今の場所を取る
  const large = [...numstat.matchAll(/(\d+)\t(\d+)\t(?:\0[^\0]+\0)?([^\0]+)/g)]
    // 移しただけのファイル(どちらも0)と、短くなったファイルは、この PR が長くしたのではない
    .filter(([, added, deleted]) => Number(added) > 0 && Number(added) >= Number(deleted))
    .map(([, , , path]) => path!)
    .filter((path) => isCode(path) && !path.endsWith(".test.ts"))
    .map((path) => ({
      path,
      lines: shell.read("git", ["show", `HEAD:${path}`]).split("\n").length,
    }))
    .filter(({ lines }) => lines > LARGE_LINES);
  if (large.length === 0) return undefined;
  return (
    `these files have more than ${LARGE_LINES} lines:\n` +
    `${large.map(({ path, lines }) => `${lines} ${path}`).join("\n")}\n` +
    "divide each by its concerns, or say in the body why it stays whole"
  );
}
