// PR のブランチを今の main の上に載せ直し、承認された中身のままなら push する。
// 作業中の checkout に触らないよう、その間だけの worktree で動かす
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAIN } from "../../../../scripts/main-branch.ts";
import type { Shell } from "../../../../scripts/shell.ts";
import { withWorktree } from "../../../../scripts/worktree.ts";

const ONTO = `origin/${MAIN}`;

// main から分かれた後に、足した行と消した行。
// 行の番号と周りの行は、main が近くを変えただけでも変わるため除く(range-diff は、それも違いとして出す)
function changedLines(shell: Shell, commit: string): string {
  const diff = ["diff", "-U0", "--no-renames", "--binary", `${ONTO}...${commit}`];
  return shell
    .read("git", diff)
    .split("\n")
    .filter((line) => !/^(?:@@|index) /.test(line))
    .join("\n");
}

// 載せ直して push したコミットを返す。ぶつかるか、中身が変われば、push せずに止める。
// head は、手元にも origin のブランチにもある、承認されたコミット
export function moveOntoMain(
  shell: Shell,
  branch: string,
  head: string,
  makeTemp = () => mkdtempSync(join(tmpdir(), "merge-pr-")),
): string {
  // rebase はマージのコミットを捨てるため、そこでぶつかりを直していると、直したものが消える
  if (shell.read("git", ["rev-list", "--merges", `${ONTO}..${head}`])) {
    throw new Error(
      `${ONTO} has moved, and ${branch} holds merge commits, which a rebase would drop`,
    );
  }
  const top = shell.read("git", ["rev-parse", "--show-toplevel"]);
  const dir = makeTemp();
  return withWorktree(shell, top, head, dir, () => {
    const { succeeded, output } = shell.attempt("git", ["rebase", "-q", ONTO], dir);
    if (!succeeded) {
      throw new Error(`the rebase onto ${ONTO} failed, and nothing was pushed:\n${output.trim()}`);
    }
    const moved = shell.read("git", ["rev-parse", "HEAD"], dir);
    console.log(shell.read("git", ["range-diff", "--no-color", ONTO, head, moved]));
    if (changedLines(shell, head) !== changedLines(shell, moved)) {
      throw new Error(
        `the rebase onto ${ONTO} changed what the branch adds or removes, and nothing was pushed`,
      );
    }
    const ref = `refs/heads/${branch}`;
    const push = ["push", "-q", `--force-with-lease=${ref}:${head}`, "origin", `${moved}:${ref}`];
    shell.read("git", push);
    return moved;
  });
}
