// 承認されたコミットを、進んだ base の上に載せ直す。載せ直した後も承認された中身のままかを、ここで確かめる
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { withWorktree } from "../../working-rules/scripts/temporary-worktree.ts";

// 使う人の設定で、出力の形が変わらないようにする
const PATCHES =
  "log -p -U0 --binary --format=format:commit --no-renames --no-color --no-ext-diff --no-textconv --no-show-signature".split(
    " ",
  );

// range のコミットごとの、足した行と消した行。
// 行の番号と周りの行は、base が近くを変えただけでも変わるため除く(range-diff は、それも違いとして出す)
const changedLines = (shell: Shell, range: string): string =>
  shell
    .read("git", [...PATCHES, range])
    .split("\n")
    .filter((line) => !/^(?:@@|index) /.test(line))
    .join("\n");

const treesIn = (shell: Shell, range: string): string =>
  shell.read("git", ["log", "--no-show-signature", "--format=%T", range]);

// head を onto の上に載せ直したコミットを返す。どのブランチも動かさず、作業中の checkout にも触らない。
// ぶつかるか、中身が変われば、投げる
export function cleanRebase(
  shell: Shell,
  head: string,
  onto: string,
  makeTemp = () => mkdtempSync(join(tmpdir(), "merge-pr-")),
): string {
  // rebase はマージのコミットを捨てるため、そこでぶつかりを直していると、直したものが消える
  if (shell.read("git", ["rev-list", "--merges", `${onto}..${head}`])) {
    throw new Error(`${head} holds merge commits, which a rebase would drop: rebase it by hand`);
  }
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  const dir = makeTemp();
  const moved = withWorktree(shell, top, head, dir, () => {
    // --no-update-refs: 使う人の設定によっては、載せ直すコミットを指す手元のブランチまで動く
    const rebase = ["rebase", "-q", "--no-update-refs", onto];
    const { succeeded, output, stopped } = shell.attempt("git", rebase, dir);
    // 途中で止められたのを(Ctrl-C)、ぶつかったのと取り違えない
    if (stopped) throw new Error("stopped while rebasing, and nothing was pushed");
    if (!succeeded) {
      // git の hint は、途中のまま残る rebase の続け方で、ここでは残らない
      const reason = output.replace(/^hint:.*\n?/gm, "").trim();
      throw new Error(
        `${head} has to be rebased onto ${onto} by hand, and nothing was pushed:\n${reason}`,
      );
    }
    return shell.read("git", ["rev-parse", "HEAD"], dir);
  });
  if (moved === head) return head;
  console.log(shell.read("git", ["range-diff", "--no-color", onto, head, moved]));
  if (changedLines(shell, `${onto}..${head}`) !== changedLines(shell, `${onto}..${moved}`)) {
    throw new Error(
      `the rebase of ${head} onto ${onto} changes what it adds or removes (above), ` +
        "and nothing was pushed: rebase it by hand, and ask for a new approval unless the only difference " +
        "is what the other branch already has",
    );
  }
  return moved;
}

// head が、approved を載せ直しただけのものでなければ、投げる(前の回が載せ直して push した後に、止まっていたとき)。
// 同じところに載せ直してみて、どのコミットのファイルも、1バイトも違わないかを見る。コミットの文は違ってよい
export function checkRebased(
  shell: Shell,
  approved: string,
  head: string,
  base: string,
  makeTemp?: () => string,
): void {
  if (head === approved) return;
  const differs = `the head is ${head}, not the approved ${approved}`;
  const start = shell.read("git", ["merge-base", base, head]);
  let expected: string;
  try {
    expected = cleanRebase(shell, approved, start, makeTemp);
  } catch (error) {
    throw new Error(`${differs}, and no clean rebase of it`, { cause: error });
  }
  if (treesIn(shell, `${start}..${expected}`) !== treesIn(shell, `${start}..${head}`)) {
    throw new Error(`${differs}, and its content isn't what a clean rebase of that gives`);
  }
}
