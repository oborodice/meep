// publish.ts が、PR に入るコミット(origin の base から今まで)について確かめること: メッセージの形。
// records.md の決まりのうち、読まなくても分かる部分。base の上に載せ直した後に呼ぶ
import type { Shell } from "../../../../scripts/shell.ts";

// 道具が付ける署名の行(Co-Authored-By: や Claude-Session:)。道具ごとに名前が違うので、形で見分ける。
// - の入らない名前は、説明の書き出し(Note: など)と区別できないので、署名とみなさない
const ATTRIBUTION = /^[a-z]+(?:-[a-z]+)+: \S/i;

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
