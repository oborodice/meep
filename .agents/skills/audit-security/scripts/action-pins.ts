// ワークフローが使う Action ごとに、固定したコミットが、横に書いた版のものかと、手入れされているかの目安を並べる(スキル criteria の security の M12)
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { readApi, type Answer } from "./github-api.ts";

const USAGE = `usage: node <skills>/audit-security/scripts/action-pins.ts
For each Action that a workflow uses, prints whether its commit is the one that the version
in the comment names, and when the Action was last released and pushed to. Reads only.
Exits with 1 when something can't be read or doesn't match, and says what.`;

// ワークフローと、このリポジトリの中の Action
const FILES = [".github/*.yml", ".github/*.yaml", "*action.yml", "*action.yaml"];

interface Use {
  // 「持ち主/名前(/フォルダ)@版」、または ./フォルダ・docker://…
  action: string;
  comment: string;
  places: string[];
}

// 同じものは1つにまとめる。読み取れない行は unread に入れる
function findUses(shell: Shell): { uses: Use[]; unread: string[] } {
  // 1つもなければ、git grep は、何も出さずに失敗で終わる
  const args = ["grep", "--no-color", "-n", "uses:", "--", ...FILES];
  const { succeeded, output } = shell.attempt("git", args);
  if (!succeeded && output !== "") throw new Error(output.trimEnd());
  const found = output.trimEnd();
  const uses = new Map<string, Use>();
  const unread: string[] = [];
  for (const match of found.split("\n").filter(Boolean)) {
    const [, place = "", text = ""] = match.match(/^(.+?:\d+):(.*)$/) ?? [];
    if (/^\s*#/.test(text)) continue;
    const [, action, comment = ""] =
      text.match(/^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)["']?\s*(?:#\s*(.*))?$/) ?? [];
    if (!action) {
      unread.push(match);
      continue;
    }
    const key = `${action} # ${comment}`;
    const use = uses.get(key) ?? { action, comment, places: [] };
    use.places.push(place);
    uses.set(key, use);
  }
  return { uses: [...uses.values()], unread };
}

// 固定したコミットについて分かったこと。合っていれば fine
function checkPin(shell: Shell, repo: string, pinned: string, comment: string) {
  if (!/^[0-9a-f]{40}$/.test(pinned)) return { fine: false, text: "not a full commit SHA" };
  const tag = comment.match(/^v?\d\S*/)?.[0];
  if (!tag) return { fine: false, text: "the comment names no version" };
  // refs/tags/ を付けて、同じ名前のブランチと取り違えないようにする。注釈付きのタグも、指すコミットで返る
  // (refs/ を省くと、注釈付きのタグだけが見つからない)
  const answer = readApi<{ sha: string }>(shell, `repos/${repo}/commits/refs/tags/${tag}`);
  if ("problem" in answer) {
    return { fine: false, text: `the tag ${tag} can't be read (${answer.problem})` };
  }
  const { sha } = answer.value;
  if (sha !== pinned) return { fine: false, text: `the tag ${tag} is another commit, ${sha}` };
  return { fine: true, text: `the tag ${tag} is this commit` };
}

// 1つの Action について出し、全部読めて、固定したコミットも合っていたかを返す
function printUse(shell: Shell, { action, comment, places }: Use): boolean {
  console.log(`${action}${comment && ` # ${comment}`}`);
  console.log(`  used in: ${places.join(", ")}`);
  if (action.startsWith("./")) {
    console.log("  part of this repository");
    return true;
  }
  const [, repo, pinned] = action.match(/^([\w.-]+\/[\w.-]+)(?:\/[^@]*)?@(.+)$/) ?? [];
  if (!repo || !pinned) {
    // docker://… など
    console.log("  not an Action on GitHub: check it by hand");
    return false;
  }
  const pin = checkPin(shell, repo, pinned, comment);
  let fine = pin.fine;
  console.log(`  pin: ${pin.text}`);
  const show = <T>(name: string, answer: Answer<T>, text: (value: T) => string) => {
    if ("problem" in answer) fine = false;
    const shown = "problem" in answer ? `can't be read (${answer.problem})` : text(answer.value);
    console.log(`  ${name}: ${shown}`);
  };
  show(
    "latest release",
    readApi<{ tag_name: string; published_at: string }>(shell, `repos/${repo}/releases/latest`),
    (release) => `${release.tag_name}, ${release.published_at.slice(0, 10)}`,
  );
  show(
    "last push",
    readApi<{ pushed_at: string; archived: boolean }>(shell, `repos/${repo}`),
    ({ pushed_at, archived }) => pushed_at.slice(0, 10) + (archived ? ", archived" : ""),
  );
  return fine;
}

// どの行も読み取れて、どの Action もよかったかを返す
function printPins(shell: Shell): boolean {
  const { uses, unread } = findUses(shell);
  if (uses.length === 0 && unread.length === 0) console.log("No workflow here uses an Action");
  for (const line of unread) console.log(`not understood: ${line}`);
  const results = uses.map((use) => printUse(shell, use));
  return unread.length === 0 && results.every(Boolean);
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  try {
    return printPins(shell) ? 0 : 1;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
