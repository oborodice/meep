// 変更を書く人とレビューする人に、基準の見出しを並べ、関わると答えた見出しの項目を出す。
// レビューでは、比べるコミットも出し、読む項目が多ければ、分けた組ごとの頼み方を出す。監査には、1つの観点の項目を全部出す。
// ほかのスキルが足すページがあれば、初めに挙げる
import { basename, join, resolve } from "node:path";
import { type Parsed, readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { findParts, pagesFor } from "../../working-rules/scripts/find-parts.ts";
import { NoPackage } from "../../working-rules/scripts/project.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { MAX_FOLDER_FILES } from "../../audit/scripts/code/code-files.ts";
import { type ReadFile, readSource } from "../../working-rules/scripts/files.ts";
import { readCriteria } from "../../audit/scripts/criteria.ts";
import {
  changedCode,
  changedPaths,
  type Commits,
  DECISIONS_FILE,
  foldersAround,
  fromBranch,
  fromPullRequest,
  readDecisions,
} from "./change.ts";
import {
  chosenBy,
  countItems,
  type Group,
  groupsForChanges,
  groupsOf,
  isForEveryChange,
  type Part,
  partsFor,
  titleOf,
} from "./choose.ts";
import {
  largeFiles,
  largeFolders,
  longFunctions,
  MAX_FILE_LINES,
  MAX_FUNCTION_LINES,
} from "./large-code.ts";

const USAGE = `usage: node <skills>/review-pr/scripts/what-to-read.ts <pr> [options]
       node <skills>/review-pr/scripts/what-to-read.ts --base <branch> [options]
       node <skills>/review-pr/scripts/what-to-read.ts --headings
       node <skills>/review-pr/scripts/what-to-read.ts --answers <file>
       node <skills>/review-pr/scripts/what-to-read.ts --viewpoint <name>
For a review, prints the commits to compare, the functions, files and folders that the change made
large (only of JavaScript, TypeScript and Svelte), and the headings of the criteria to answer. Then,
with the answers, the items under each heading that holds for every change or that the change
concerns, or, when they are too many to read at a time, a brief for each part of the review.
Before all that, except with --decisions, it names each page that another installed skill adds to the
skill at work.
  --base <branch>  the commits of the branch checked out here that origin/<branch> lacks
  --headings       before a change is written: only the headings to answer
  --answers <file> the answers, written as the list of headings says; without <pr> or --base, prints
                   only the items
  --part <name>    with the answers: only what this part of the review reads
  --briefs         with the answers: a brief also when one part is enough
  --decisions      instead of all that, why the change is as it is: the pull request's description or,
                   for a branch, the file that \`git rev-parse --git-path ${DECISIONS_FILE}\` names
  --viewpoint <name>
                   for an audit: every item of one viewpoint, such as refactoring`;
const SKILLS = join(import.meta.dirname, "../..");
// 大きいものに当てる項目と、その見出し。見出しは、答えるときの名前のまま
export const LARGE_CODE_ITEMS = {
  functions: { number: "C6", heading: "refactoring, Size" },
  files: { number: "C2", heading: "refactoring, Size" },
  folders: { number: "A14", heading: "architecture, Where code sits" },
};

// PR のファイルの名前に入れた改行で、このスクリプトの出力に見える行を作らせない
const onOneLine = (text: string): string => (/\p{Cc}/u.test(text) ? JSON.stringify(text) : text);

// どの組にも出す: 見出しに誤って no と答えていても、見た人が気づけるように
function largeCode(shell: Shell, commits: Commits): string[] {
  const { before, after } = changedCode(shell, commits);
  const folders = foldersAround(shell, commits);
  const listed = (
    what: string,
    { number, heading }: { number: string; heading: string },
    found: string[],
  ): string[] =>
    found.length === 0
      ? []
      : [
          `${what} that the change adds or makes larger, which ${number} under "${heading}" is about:`,
          ...found.map((line) => `  ${onOneLine(line)}`),
        ];
  const functionsAndFiles = (): string[] => [
    ...listed(
      `Functions over ${MAX_FUNCTION_LINES} lines of code`,
      LARGE_CODE_ITEMS.functions,
      longFunctions(before, after),
    ),
    ...listed(
      `Files over ${MAX_FILE_LINES} lines of code`,
      LARGE_CODE_ITEMS.files,
      largeFiles(before, after),
    ),
  ];
  // 大きさは、手がかりでしかない。測る道具のないプロジェクトでも、残りは出す
  const measured = (): string[] => {
    try {
      return functionsAndFiles();
    } catch (error) {
      if (!(error instanceof NoPackage)) throw error;
      return [
        `Functions and files not measured, so look for large ones yourself: ${error.message}`,
      ];
    }
  };
  return [
    ...measured(),
    ...listed(
      `Folders over ${MAX_FOLDER_FILES} files, tests aside,`,
      LARGE_CODE_ITEMS.folders,
      largeFolders(folders.before, folders.after),
    ),
  ];
}

// リンクの行き先は、見出しを選ぶ役に立たない
const withoutTargets = (line: string): string => line.replace(/\]\([^)]*\)/g, "]");

const namesOf = (groups: Group[]): string => groups.map(titleOf).join("; ");

function headingsOf(groups: Group[]): string[] {
  const asked = groups.filter((group) => !isForEveryChange(group));
  return [
    `Hold for every change, so give no answer, and their items are printed with the others: ${namesOf(groups.filter(isForEveryChange))}`,
    `Headings of the criteria: ${asked.length}. For each, answer: could this change break a rule under it, also by something forgotten? What only an audit reads is left out.`,
    'Write each answer on a line of its own in a file: "<heading>: yes" or "<heading>: no, <why not>", with the heading as it stands after "- ". Then run the script again with --answers <file>.',
    ...asked.flatMap((group) => [
      `- ${titleOf(group)}`,
      ...group.section.intro.map((line) => `  ${withoutTargets(line)}`),
    ]),
  ];
}

const itemsOf = (groups: Group[], readFile: ReadFile): string[] => [
  `Items of the criteria: ${countItems(groups)}`,
  "Read an entry, a device or a screen in an item as what comes nearest to it in this project.",
  ...groups.flatMap((group, i) => [
    ...(group.viewpoint === groups[i - 1]?.viewpoint
      ? []
      : [
          "",
          `=== ${group.viewpoint}: criteria/${group.viewpoint}.md in <skills>/, in the folder parts/ of each skill that adds to it, and in .agents/project/, as far as they exist, with links that start from <skills>/criteria/`,
          ...readCriteria(group.viewpoint, readFile).opening,
        ]),
    "",
    `=== ${titleOf(group)}`,
    ...group.section.intro,
    ...group.section.items,
  ]),
];

// args は、どの変更を、どの答えで見るかを決める引数。分けた組のどれも、同じ変更を読む。その間に PR に push されると、
// 組ごとに違うものを見ることになるため、比べるコミット(diff)も渡す
const briefsOf = (parts: Part[], args: string, folder: string, diff: string): string[] => [
  `Parts of the review: ${parts.length}. Each goes through the whole change on its own, with its brief as it stands:`,
  ...parts.flatMap(({ name, groups }) => [
    "",
    `=== ${name}: ${countItems(groups)} items of the criteria`,
    `Read ${join(SKILLS, "review-pr/SKILL.md")} and follow it, from the folder ${folder}, with these arguments: ${args} --part ${name}`,
    "Leave the file of answers unopened until the skill's step 3: it holds the author's reasons, and only the script needs it before.",
    `The change is \`${diff}\`: when the script prints another, say so and stop.`,
  ]),
];

function partNamed(parts: Part[], name: string): Part {
  const part = parts.find((each) => each.name === name);
  if (part) return part;
  throw new Error(`no part "${name}" here, only: ${parts.map((each) => each.name).join(", ")}`);
}

const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const OPTIONS = {
  base: text,
  headings: flag,
  answers: text,
  part: text,
  briefs: flag,
  decisions: flag,
  viewpoint: text,
};
type Args = Parsed<typeof OPTIONS>;

function fitTogether({ values, positionals }: Args): boolean {
  const { base, answers, part, briefs } = values;
  const isReview = base !== undefined || positionals.length > 0;
  if (!isReview) {
    const alone = Object.keys(values).length === 1;
    return alone && (values.headings || answers !== undefined || values.viewpoint !== undefined);
  }
  if (values.headings || values.viewpoint !== undefined) return false;
  if (answers === undefined && (briefs || part !== undefined)) return false;
  if (briefs && part !== undefined) return false;
  if (base !== undefined) return positionals.length === 0;
  return positionals.length === 1 && /^\d+$/.test(positionals[0]);
}

function review(
  { values, positionals }: Args,
  shell: Shell,
  readFile: ReadFile,
  folder: string,
): string[] {
  const { base, answers, part: name, briefs } = values;
  const { commits, origin } =
    base === undefined ? fromPullRequest(shell, positionals[0]) : fromBranch(shell, base);
  const diff = `git diff ${commits.join(" ")}`;
  const paths = changedPaths(shell, commits);
  if (paths.length === 0) throw new Error(`nothing changed in ${diff}`);
  const opening = [origin, `Diff: ${diff}`, ...largeCode(shell, commits)];

  const groups = groupsForChanges(readFile);
  if (answers === undefined) return [...opening, ...headingsOf(groups)];
  const parts = partsFor(chosenBy(readFile(answers), groups));
  if (name === undefined && (briefs || parts.length > 1)) {
    const target = positionals[0] ?? `--base ${base}`;
    const args = `${target} --answers "${resolve(folder, answers)}"`;
    return [...opening, ...briefsOf(parts, args, folder, diff)];
  }
  const part = name === undefined ? parts[0] : partNamed(parts, name);
  const always = part.groups.filter(isForEveryChange);
  return [
    ...opening,
    `Headings for every change: ${always.length > 0 ? namesOf(always) : "another part's"}`,
    ...itemsOf(part.groups, readFile),
  ];
}

type Task = { skills: string[]; lines: string[] };

// 印刷するものと、どのスキルの仕事のためか
function whatToRead(args: Args, shell: Shell, readFile: ReadFile, folder: string): Task {
  const { values, positionals } = args;
  const { base, headings, answers, viewpoint } = values;
  if (viewpoint !== undefined) {
    const lines = itemsOf(groupsOf(viewpoint, readFile), readFile);
    return { skills: ["audit", `audit-${viewpoint}`], lines };
  }
  if (headings) return { skills: ["work-issue"], lines: headingsOf(groupsForChanges(readFile)) };
  if (values.decisions) {
    return { skills: [], lines: [readDecisions(shell, readFile, positionals[0])] };
  }
  if (answers !== undefined && base === undefined && positionals.length === 0) {
    const chosen = chosenBy(readFile(answers), groupsForChanges(readFile));
    return { skills: ["work-issue"], lines: itemsOf(chosen, readFile) };
  }
  return { skills: ["review-pr"], lines: review(args, shell, readFile, folder) };
}

// ほかのスキルが、その仕事のスキルのページに足すページと、どのページに足すか
const addedPages = (skills: string[], parts: string[]): string[] =>
  skills.flatMap((skill) =>
    pagesFor(skill, parts).map((page) => {
      const own = basename(page) === `${skill}.md` ? "SKILL.md" : basename(page);
      return `Read ${page} together with <skills>/${skill}/${own}`;
    }),
  );

export function main(
  args: string[],
  shell: Shell,
  readFile: ReadFile,
  folder: string,
  parts = findParts,
): number {
  const parsed = readArgs(OPTIONS, fitTogether, args);
  if ("help" in parsed) return showUsage(USAGE, parsed);
  try {
    const { skills, lines } = whatToRead(parsed, shell, readFile, folder);
    console.log([...addedPages(skills, parts()), ...lines].join("\n"));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2), realShell, readSource, process.cwd());
}
