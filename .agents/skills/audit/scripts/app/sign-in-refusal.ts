// サインインを断られた理由の言葉。画面でサインインするもの(app.ts)と、画面を通さないもの(signed-in-headers.ts)が使う
import { BUILD } from "./prepare.ts";

const PREPARE = "node .claude/skills/audit/scripts/app/prepare.ts";

// ありそうな原因が分かる番号には、それと、どうすればよいかを添える。retryAfter は、答えの見出し retry-after
export function signInRefusal(status: number, retryAfter?: string | null): string {
  const causes: Record<number, string> = {
    401:
      "The server has another passphrase. When startServer was given one, give it to signIn too. " +
      "Otherwise a .dev.vars in this checkout probably sets it, which wins over " +
      "the one the audit scripts use: run this in a worktree without that file",
    // 画面は自分のビルドの名前を、画面を通さないものは BUILD を送る
    409:
      "The server runs another build than the one that asks. Reload a tab that was opened before; " +
      `for a script without a page, make the build named ${BUILD} again: ${PREPARE}`,
    429:
      "Too many wrong passphrases were tried on this checkout's local data. " +
      "If it has a .dev.vars, run this in a worktree without that file. " +
      `Otherwise wait ${retryAfter} seconds, or, if nobody needs that data, ` +
      `stop every server on it and delete it for good with ${PREPARE} --empty`,
  };
  const cause = causes[status];
  return `Not signed in: ${status}${cause ? `. ${cause}` : ""}`;
}
