// 渡した語のどれかを、題・本文・コメントのどこかに持つ issue と開いた PR を、当たった語の多い順に出す。語がなければ全部を出す。
// 語を GitHub の検索に渡さず、全部を読んでから手元で探す。GitHub の検索は、語の一部(renam 等)では見つけず、
// 1分に30回を超えると断り、語の中の「repo:」や「OR」等を条件として読む
import { readArgs, showUsage } from "./args.ts";
import { printFailure } from "./failure.ts";
import { readList } from "./github-list.ts";
import { realShell, type Shell } from "./shell.ts";

const USAGE = `usage: node <skills>/working-rules/scripts/find-issues.ts ['<word or phrase>'…]
Prints the issues, closed ones too, and the open pull requests that hold one of the words in the title, the text
or a comment (not one of a pull request's review), those with the most words first. Without a word, prints them all.
A rare word finds best, such as a component or a constant: a common one is in a hundred issues. An argument is
found only as a whole, with any quotes or is:open in it; case and line breaks don't matter. Part of a word finds
its longer forms: renam finds rename and renaming.`;

const ISSUES = ".[] | {number, title, body, state, state_reason, author_association, pull_request}";
const COMMENTS = ".[] | {issue_url, body}";

interface Issue {
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  state_reason: string | null;
  author_association: string;
  // issue なら null
  pull_request: object | null;
}

interface Comment {
  issue_url: string;
  body: string;
}

interface Found {
  issue: Issue;
  words: string[];
}

// GitHub は、PR も issue の一覧に入れて返す
function readIssues(shell: Shell): Issue[] {
  const all = readList<Issue>(shell, "issues?state=all&per_page=100", ISSUES);
  return all.filter((issue) => issue.pull_request === null || issue.state === "open");
}

// 探す語も、探される文も、この形にして比べる。大文字と小文字、空白の数と種類(改行も)を区別しない
const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

function findIssues(shell: Shell, words: string[]): Found[] {
  const issues = readIssues(shell);
  const comments = Map.groupBy(
    readList<Comment>(shell, "issues/comments?per_page=100", COMMENTS),
    ({ issue_url }) => Number(issue_url.split("/").at(-1)),
  );
  return issues
    .map((issue) => {
      const bodies = (comments.get(issue.number) ?? []).map((comment) => comment.body);
      const texts = [issue.title, issue.body ?? "", ...bodies].map(plain);
      return { issue, words: words.filter((word) => texts.some((text) => text.includes(word))) };
    })
    .filter((found) => found.words.length > 0)
    .toSorted((a, b) => b.words.length - a.words.length);
}

// 誰でも issue を書けるため、書いた人とリポジトリの関わり(MEMBER、NONE 等)も出す
function describeIssue(issue: Issue): string {
  const kind = issue.pull_request === null ? "" : "pull request, ";
  const state = issue.state === "open" ? "open" : (issue.state_reason ?? "closed");
  return `#${issue.number} (${kind}${state}, by ${issue.author_association}) ${issue.title}`;
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, () => true, args);
  if ("help" in read) return showUsage(USAGE, read);
  const words = [...new Set(read.positionals.map(plain).filter(Boolean))];
  try {
    if (words.length === 0) {
      for (const issue of readIssues(shell)) console.log(describeIssue(issue));
      return 0;
    }
    const found = findIssues(shell, words);
    if (found.length === 0) {
      const sought = words.map((word) => `"${word}"`).join(" or ");
      console.log(`No issue or open pull request holds ${sought}.`);
    }
    for (const { issue, words: held } of found) {
      console.log(`${describeIssue(issue)} [${held.join(", ")}]`);
    }
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
