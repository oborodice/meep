// レビューする変更(PR か、ここに取り出してあるブランチ)の範囲と、変わったファイルを、gh と git から読む。
// これから書く変更なら、変えるつもりのファイルを、今の中身から読む(expectedFiles)
import { isAbsolute, normalize } from "node:path";
import { failureText } from "../../../../scripts/failure.ts";
import { fetchOrigin } from "../../../../scripts/fetch-origin.ts";
import { forkPoint } from "../../../../scripts/fork-point.ts";
import type { Shell } from "../../../../scripts/shell.ts";
import {
  type CodeFile,
  type Folder,
  foldersOf,
  isCode,
  isTest,
  type ReadFile,
} from "../../audit/scripts/code/code-files.ts";

// git diff に渡す2つのコミット: 分かれたところと、変更の最後
export type Commits = [from: string, to: string];

interface Change {
  commits: Commits;
  origin: string;
}

export interface ChangedFile {
  path: string;
  // 足した行と消した行。まだ変えていないファイルなら、今ある全部の行(expectedFiles)。コメントだけの行は入らない。
  // どんな行になるか分からなければ、undefined
  lines?: string[];
}

// GitHub の答えのうち、ここで使うところ
interface PullRequest {
  base: { ref: string; sha: string; repo: { id: number } };
  // 消されたフォークは null
  head: { sha: string; repo: { id: number } | null };
  user: { login: string; type: string };
  // 何も書いていなければ null
  body: string | null;
}

const NEEDS_ORIGIN =
  "look whether the branch is still there, and whether `origin` here is the repository on GitHub";
const NEEDS_HISTORY = "in a shallow clone, first run: git fetch --unshallow origin";

// git の言葉だけでは、何が足りないか分からないことのあるもの(run)。失敗したら、考えられるわけ(hint)を添えて投げる
function orExplain<T>(run: () => T, hint: string): T {
  try {
    return run();
  } catch (error) {
    throw new Error(`${failureText(error)}\n${hint}`);
  }
}

const mergeBase = (shell: Shell, base: string, head: string): string =>
  orExplain(() => shell.read("git", ["merge-base", base, head]), NEEDS_HISTORY);

const readPullRequest = (shell: Shell, pr: string): PullRequest =>
  JSON.parse(shell.read("gh", ["api", `repos/{owner}/{repo}/pulls/${pr}`]));

export function fromPullRequest(shell: Shell, pr: string): Change {
  const { base, head, user } = readPullRequest(shell, pr);
  // refs/ から書く: - で始まる名前のブランチを、git のオプションと読ませない
  const refs = [`refs/heads/${base.ref}`, `refs/pull/${pr}/head`];
  orExplain(() => fetchOrigin(shell, refs), NEEDS_ORIGIN);
  // このリポジトリにブランチを作れるのは、書き込める人とボットだけ。ボットの PR は、外のパッケージのコードを運ぶ
  const outside = head.repo?.id !== base.repo.id || user.type === "Bot";
  return {
    commits: [mergeBase(shell, base.sha, head.sha), head.sha],
    origin: `Pull request #${pr} by ${user.login}, ${
      outside ? 'from OUTSIDE: see "From outside" in the skill before you go on' : "from inside"
    }`,
  };
}

export function fromBranch(shell: Shell, base: string): Change {
  // コミットしていない変更は差分に入らない。気づかずに見ないまま終わらせない
  if (shell.read("git", ["status", "--porcelain", "--untracked-files=normal"]) !== "") {
    throw new Error(
      "there are uncommitted changes, which the review would miss: whoever made them commits them first",
    );
  }
  const from = orExplain(
    () => shell.read("git", ["rev-parse", "--verify", `origin/${base}`]),
    `run git fetch origin, then ${NEEDS_ORIGIN}`,
  );
  const to = shell.read("git", ["rev-parse", "--verify", "HEAD"]);
  const start = mergeBase(shell, from, to);
  // base が書き換えられると、前の base のコミットまで、このブランチの変更に見える。
  // 見つからない(空)ときは、書き換えられたかどうか分からないので、止めない
  const known = forkPoint(shell, `origin/${base}`);
  if (known !== "" && known !== start) {
    throw new Error(
      `origin/${base} was rewritten after this branch left it, and the diff may hold commits that it dropped: ` +
        "whoever made the change first runs node .claude/skills/work-issue/scripts/squash.ts",
    );
  }
  return {
    commits: [start, to],
    origin: "The branch checked out here",
  };
}

// 変更した人が、レビューの前に理由を書いておくところ。コミットには入らず、作業ツリーごとに分かれる
export const DECISIONS_FILE = "review-decisions.md";

function readIfThere(readFile: ReadFile, path: string): string {
  try {
    return readFile(path);
  } catch {
    return "";
  }
}

// なぜそう変えたか。PR なら説明文、まだ PR のないブランチなら、変更した人が書いたファイル
export function readDecisions(shell: Shell, readFile: ReadFile, pr?: string): string {
  const path = shell.read("git", ["rev-parse", "--git-path", DECISIONS_FILE]);
  const decisions =
    pr === undefined ? readIfThere(readFile, path) : (readPullRequest(shell, pr).body ?? "");
  if (decisions.trim() !== "") return decisions;
  const place = pr === undefined ? path : `the description of #${pr}`;
  throw new Error(`the author wrote down no decisions in ${place}`);
}

// # と -- で始まるコメント(YAML、SQL)は知らない。行で選ぶ見出しは、そのファイルを読まない
const COMMENT = /^\s*(?:\/\/|\/?\*|<!--)/;
// コメントだけの行か。文書と CSS では、* で始まる行も本文なので、コメントも残す
export const isCommentLine = (path: string, line: string): boolean =>
  !/\.(?:md|css)$/.test(path) && COMMENT.test(line);

// 読む人の git の設定で、出力が変わらないようにする
const PLAIN = ["diff", "--no-relative", "--no-ext-diff", "--no-textconv", "--no-color"];
// 名前を変えたファイルは、消したものと足したものに分ける。前の場所と後の場所の、どちらの項目も当てるため
const DIFF = [...PLAIN, "--no-renames"];

const changedPaths = (shell: Shell, commits: Commits, options: string[] = []): string[] =>
  shell
    .read("git", [...DIFF, "--name-only", "-z", ...options, ...commits])
    .split("\0")
    .filter((path) => path !== "");

export function changedFiles(shell: Shell, commits: Commits): ChangedFile[] {
  return changedPaths(shell, commits).map((path) => {
    // コードは、git がバイナリと見なすもの(NUL の入ったもの)も、行を読む。読めなければ、黙って項目が減る
    const options = isCode(path) ? ["-U0", "--text"] : ["-U0"];
    const file = `:(literal,top)${path}`;
    const patch = shell.read("git", [...DIFF, ...options, ...commits, "--", file]);
    const text = patch.split("\n");
    const hunks = text.slice(text.findIndex((line) => line.startsWith("@@")));
    const lines = hunks.filter((line) => /^[+-]/.test(line)).map((line) => line.slice(1));
    return { path, lines: lines.filter((line) => !isCommentLine(path, line)) };
  });
}

// これから変えるつもりのファイル。どの行が変わるかはまだ分からないため、今ある行の全部を、変わる行とみなす。
// これで選ぶ項目は、変えた後の差分で選ぶものの 99%(マージ済みの PR の新しいほうから60)を含む
export function expectedFiles(readFile: ReadFile, paths: string[]): ChangedFile[] {
  return paths.map((path) => {
    // 場所の合わない道のりは、どの項目も黙って呼び出さない
    if (isAbsolute(path) || normalize(path) !== path || path.startsWith("..")) {
      throw new Error(`write ${path} as git does, from the repository's root`);
    }
    try {
      const lines = readFile(path).split("\n");
      return { path, lines: lines.filter((line) => !isCommentLine(path, line)) };
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return { path };
      throw error;
    }
  });
}

// 変わったコード(テストを除く)の、変更の前と後の中身
export function changedCode(
  shell: Shell,
  commits: Commits,
): { before: CodeFile[]; after: CodeFile[] } {
  // あるファイルだけを読む: 足したファイル(a)は前になく、消したファイル(d)は後にない
  const read = (commit: string, without: string): CodeFile[] =>
    changedPaths(shell, commits, [`--diff-filter=${without}`])
      .filter((path) => isCode(path) && !isTest(path))
      .map((path) => ({ path, source: shell.read("git", ["show", `${commit}:${path}`]) }));
  const [from, to] = commits;
  return { before: read(from, "a"), after: read(to, "d") };
}

// 変更の前と後の、コードのあるフォルダ。変わらなかったファイルも数えるため、差分ではなく、全部のファイルから出す
export function foldersAround(
  shell: Shell,
  [from, to]: Commits,
): { before: Folder[]; after: Folder[] } {
  const read = (commit: string): Folder[] =>
    foldersOf(
      shell.read("git", ["ls-tree", "-r", "--full-tree", "--name-only", "-z", commit]).split("\0"),
    );
  return { before: read(from), after: read(to) };
}

// レビューする人が読む差分の文字数。道具が書いたファイルは、読むものに数えない。
// openapi.yml も道具が書くが、基準の項目が読むので数える
export function diffSize(shell: Shell, commits: Commits): number {
  const generated = [":(top,exclude)package-lock.json", ":(top,exclude)migrations/meta"];
  // 名前を変えただけのファイルは、見出しだけになるように数える
  const options = ["--find-renames", "-U3"];
  return shell.read("git", [...PLAIN, ...options, ...commits, "--", ":(top)", ...generated]).length;
}
