// 変更の差分から、レビューで見るものを出す。大きな変更なら、分けて頼む相手ごとの頼み方を出す。
// 変更を書く前には、変えるつもりのファイルから、書く人が読む項目を出す。監査には、1つの観点の項目を全部出す
import { join } from "node:path";
import { type Parsed, readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";
import {
  MAX_FOLDER_FILES,
  type ReadFile,
  readSource,
} from "../../audit/scripts/code/code-files.ts";
import { readCriteria } from "../../audit/scripts/criteria.ts";
import { firstFew } from "../../audit/scripts/print-list.ts";
import {
  changedCode,
  changedFiles,
  type Commits,
  DECISIONS_FILE,
  diffSize,
  expectedFiles,
  foldersAround,
  fromBranch,
  fromPullRequest,
  readDecisions,
} from "./change.ts";
import {
  countItems,
  type Group,
  groupsFor,
  listsFor,
  type Part,
  partsCovering,
  partsFor,
} from "./choose.ts";
import { GROUPS } from "./groups.ts";
import {
  largeFiles,
  largeFolders,
  longFunctions,
  MAX_FILE_LINES,
  MAX_FUNCTION_LINES,
} from "./large-code.ts";

const USAGE = `usage: node .claude/skills/review-pr/scripts/what-to-read.ts <pr> [options]
       node .claude/skills/review-pr/scripts/what-to-read.ts --base <branch> [options]
       node .claude/skills/review-pr/scripts/what-to-read.ts --files <path>...
       node .claude/skills/review-pr/scripts/what-to-read.ts --viewpoint <name>
Prints the commits to compare, the functions, files and folders that the change made large, the
lists of docs/REVIEWING.md to apply, and the items of .agents/criteria/ that fit the changed
files. For a large change it prints a brief for each of the agents that share the review instead of
the lists and the items.
  --files          before a change is written: only the items that fit the files it will change or
                   add, tests included, each by its path from the repository's root
  --viewpoint <name>
                   for an audit: every item of one viewpoint, such as refactoring
  --base <branch>  the commits of the branch checked out here that origin/<branch> lacks
  --part <name>    only what the agent with this part reads
  --briefs         a brief also when one agent is enough
  --since <hash>   briefs only for the parts with something new to read since the review that ended
                   at this commit
  --decisions      instead of all that, why the change is as it is: the pull request's description or,
                   for a branch, the file that \`git rev-parse --git-path ${DECISIONS_FILE}\` names`;
// コミットの名前。ほかのものは、git のオプションにもなる
const HASH = /^[0-9a-f]{7,40}$/;
const SKILLS = join(import.meta.dirname, "../..");
// 全部のファイルが当たる見出しもあるため、並べるのは初めのいくつかだけ
export const MAX_SHOWN_FILES = 3;

// PR のファイルの名前に入れた改行で、このスクリプトの出力に見える行を作らせない
const onOneLine = (text: string): string => (/\p{Cc}/u.test(text) ? JSON.stringify(text) : text);

// 分けて頼むときも、頼む前に見えるように出す
function largeCode(shell: Shell, commits: Commits): string[] {
  const { before, after } = changedCode(shell, commits);
  const folders = foldersAround(shell, commits);
  const listed = (what: string, item: string, found: string[]): string[] =>
    found.length === 0
      ? []
      : [
          `${what} that the change adds or makes larger, for "${item}" in the list Code:`,
          ...found.map((line) => `  ${onOneLine(line)}`),
        ];
  return [
    ...listed(
      `Functions over ${MAX_FUNCTION_LINES} lines of code`,
      "Function size",
      longFunctions(before, after),
    ),
    ...listed(
      `Files over ${MAX_FILE_LINES} lines of code`,
      "File boundaries",
      largeFiles(before, after),
    ),
    ...listed(
      `Folders over ${MAX_FOLDER_FILES} files, tests aside,`,
      "Folders",
      largeFolders(folders.before, folders.after),
    ),
  ];
}

const itemsOf = (groups: Group[], readFile: ReadFile): string[] => [
  `Items of the criteria: ${countItems(groups)}`,
  ...groups.flatMap(({ viewpoint, heading, because, section }, i) => [
    ...(viewpoint === groups[i - 1]?.viewpoint
      ? []
      : [
          "",
          `=== ${viewpoint}: .agents/criteria/**/${viewpoint}.md, with links that start from .agents/criteria/`,
          ...readCriteria(viewpoint, readFile).opening,
        ]),
    "",
    `=== ${viewpoint}, "${heading}"${because.length === 0 ? "" : `, for ${firstFew(because.map(onOneLine), MAX_SHOWN_FILES)}`}`,
    ...section.intro,
    ...section.items,
  ]),
];

// 1つの観点の全部。監査は、変わったファイルで選ばない
const everyGroup = (viewpoint: string, readFile: ReadFile): Group[] =>
  [...readCriteria(viewpoint, readFile).sections].map(([heading, section]) => ({
    viewpoint,
    heading,
    because: [],
    section,
  }));

function itemsBeforeWriting(paths: string[], readFile: ReadFile): string[] {
  const expected = expectedFiles(readFile, paths);
  const added = expected.filter(({ lines }) => !lines).map(({ path }) => onOneLine(path));
  // 書き間違えた道のりも、足すファイルに見える
  const notThere =
    added.length > 0 ? [`Not there yet, so any line could come: ${added.join(", ")}`] : [];
  return [...notThere, ...itemsOf(groupsFor(GROUPS, expected, readFile), readFile)];
}

const contentsOf = ({ lists, groups }: Part, readFile: ReadFile): string[] => [
  `Lists of docs/REVIEWING.md: ${lists.join(", ") || "none"}`,
  ...itemsOf(groups, readFile),
];

// target は、どの変更かを決める引数。頼む相手が、同じ変更を読む。その間に PR に push されると、相手ごとに違うものを見ることになるため、比べるコミット(diff)も渡す
const briefsOf = (parts: Part[], target: string, folder: string, diff: string): string[] => [
  parts.length === 0
    ? "Agents to start: 0. Nothing that a part reads has changed since that commit."
    : `Agents to start: ${parts.length}, at the same time, each with one of these briefs as it stands:`,
  ...parts.flatMap(({ name, lists, groups }) => [
    "",
    `=== ${name}: ${[...lists, ...(groups.length > 0 ? [`${countItems(groups)} items of the criteria`] : [])].join(", ")}`,
    `Read ${join(SKILLS, "review-pr/SKILL.md")} and follow it, from the folder ${folder}, with these arguments: ${target} --part ${name}`,
    `The change is \`${diff}\`: when the script prints another, say so and stop.`,
  ]),
];

function partNamed(parts: Part[], name: string | undefined): Part | undefined {
  const part = parts.length === 1 ? parts[0] : parts.find((each) => each.name === name);
  if (name === undefined || part?.name === name) return part;
  throw new Error(`no part "${name}" here, only: ${parts.map((each) => each.name).join(", ")}`);
}

function dividedReview(shell: Shell, readFile: ReadFile, commits: Commits): Part[] {
  const files = changedFiles(shell, commits);
  if (files.length === 0) throw new Error(`nothing changed in git diff ${commits.join(" ")}`);
  const groups = groupsFor(GROUPS, files, readFile);
  return partsFor(listsFor(files), groups, diffSize(shell, commits));
}

// news は、前のレビューの最後のコミットと、今の最後のコミット
function partsWithNews(shell: Shell, readFile: ReadFile, parts: Part[], news: Commits): Part[] {
  const files = changedFiles(shell, news);
  if (files.length === 0) return [];
  return partsCovering(parts, listsFor(files), groupsFor(GROUPS, files, readFile));
}

const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const OPTIONS = {
  base: text,
  part: text,
  briefs: flag,
  since: text,
  decisions: flag,
  files: flag,
  viewpoint: text,
};

function fitTogether({ values, positionals }: Parsed<typeof OPTIONS>): boolean {
  const { base, part, briefs, since, files, viewpoint } = values;
  const alone = Object.keys(values).length === 1;
  if (viewpoint !== undefined) return alone && positionals.length === 0;
  if (files) return alone && positionals.length > 0;
  if (since !== undefined && !HASH.test(since)) return false;
  if (part !== undefined && (briefs || since !== undefined)) return false;
  if (base !== undefined) return positionals.length === 0;
  return positionals.length === 1 && /^\d+$/.test(positionals[0]);
}

export function main(args: string[], shell: Shell, readFile: ReadFile, folder: string): number {
  const parsed = readArgs(OPTIONS, fitTogether, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const { base, part, briefs, since, decisions, files, viewpoint } = parsed.values;
  const [pr] = parsed.positionals as [string?];
  try {
    if (viewpoint !== undefined) {
      console.log(itemsOf(everyGroup(viewpoint, readFile), readFile).join("\n"));
      return 0;
    }
    if (files) {
      console.log(itemsBeforeWriting(parsed.positionals, readFile).join("\n"));
      return 0;
    }
    if (decisions) {
      console.log(readDecisions(shell, readFile, pr));
      return 0;
    }
    const { commits, origin } =
      base === undefined ? fromPullRequest(shell, parsed.positionals[0]) : fromBranch(shell, base);
    const diff = `git diff ${commits.join(" ")}`;
    const all = dividedReview(shell, readFile, commits);
    const mine = briefs || since !== undefined ? undefined : partNamed(all, part);
    const news =
      since === undefined ? all : partsWithNews(shell, readFile, all, [since, commits[1]]);
    const parts = mine ? [mine] : news;

    const seesCode = parts.some(({ lists }) => lists.includes("Code"));
    const large = seesCode ? largeCode(shell, commits) : [];
    const contents = mine
      ? contentsOf(mine, readFile)
      : briefsOf(parts, pr ?? `--base ${base}`, folder, diff);
    console.log([origin, `Diff: ${diff}`, ...large, ...contents].join("\n"));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2), realShell, readSource, process.cwd());
}
