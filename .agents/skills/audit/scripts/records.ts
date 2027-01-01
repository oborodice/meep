// 監査の記録(1回ごとに、1つの issue に付けるコメント)を、読み、付ける
import { readFileSync } from "node:fs";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { printFailure } from "../../working-rules/scripts/failure.ts";
import { readList } from "../../working-rules/scripts/github-list.ts";
import { sendToGitHub } from "../../working-rules/scripts/github-send.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

// 記録を付ける issue
const ISSUE = "178";
const USAGE = `usage: node <skills>/audit/scripts/records.ts read [<viewpoint>…]
       node <skills>/audit/scripts/records.ts post <file>
read prints the records on #${ISSUE}, oldest first, then for each viewpoint the commit it was last
audited at and, when that audit saw only what had changed, the commit of the last one that saw everything. It leaves out audits of a few items.
post adds the record in <file> to #${ISSUE}, unless a later read couldn't make sense of it.`;
const FIRST_LINE = "# Audit record";
const VIEWPOINTS = /^- Viewpoints: (.+)$/m;
// 誰でもコメントできるので、記録として読むのは、この立場の人のものだけ
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];

interface Comment {
  association: string;
  url: string;
  body: string;
}

interface Audited {
  commit: string;
  viewpoints: string[];
  // そのうち、変わった所だけでなく、全体を見たもの
  whole: string[];
}

// 観点を並べた行を、かっこの外のコンマで分ける
const partsOf = (viewpoints: string) => viewpoints.split(/,(?![^(]*\))/).map((part) => part.trim());

// これから付ける記録では、どの観点にも、どこまで見たかを書く(まとめて書くと、初めの方の観点が、全体を見たことになる)
const SCOPED = /^[a-z]+ \((?:whole|changed since [0-9a-f]{7,40}|only .+)\)$/;

// どのコミットを、どの観点で見たか。書いてある行がなければ undefined
function auditedIn(body: string): Audited | undefined {
  const commit = /^- Commit: ([0-9a-f]{40})$/m.exec(body)?.[1];
  const viewpoints = VIEWPOINTS.exec(body)?.[1];
  if (!commit || !viewpoints) return undefined;
  // 「security (whole), sync (changed since …), docs (only W24, W44)」の、かっこの前の名前。かっこのない古い記録は、全体を見たもの
  // 選んだ項目だけを見たものは、入れない(そこから先だけを次に見ると、ほかの項目が抜けるため)
  const parts = partsOf(viewpoints).filter((part) => !part.includes("(only"));
  const names = (of: string[]) => of.map((part) => part.split(" ")[0]);
  return {
    commit,
    viewpoints: names(parts),
    whole: names(parts.filter((part) => !part.includes("(") || part.endsWith("(whole)"))),
  };
}

function readComments(shell: Shell): Comment[] {
  return readList(
    shell,
    `issues/${ISSUE}/comments`,
    ".[] | {association: .author_association, url: .html_url, body}",
  );
}

// 読めない記録があれば、そう伝えて false を返す
function read(shell: Shell, viewpoints: string[]): boolean {
  const records = readComments(shell)
    .filter(({ association, body }) => TRUSTED.includes(association) && body.startsWith(FIRST_LINE))
    .map(({ url, body }) => ({ url, body, audited: auditedIn(body) }));
  for (const { url, body } of records) console.log(`=== ${url}\n${body}\n`);
  for (const viewpoint of viewpoints) {
    const last = records.findLast(({ audited }) => audited?.viewpoints.includes(viewpoint));
    const whole = records.findLast(({ audited }) => audited?.whole.includes(viewpoint));
    const at = (record: typeof last) => `${record?.audited?.commit}, ${record?.url}`;
    console.log(
      last ? `${viewpoint}: last audited at ${at(last)}` : `${viewpoint}: no record to start from`,
    );
    if (last && !whole) console.log(`${viewpoint}: no record of a whole audit`);
    if (whole && whole !== last) console.log(`${viewpoint}: last audited whole at ${at(whole)}`);
  }
  const unread = records.filter(({ audited }) => !audited);
  for (const { url } of unread) {
    console.error(
      `not used, without a line "- Commit: <full hash>" or "- Viewpoints: <names>": ${url}`,
    );
  }
  return unread.length === 0;
}

function post(shell: Shell, file: string, body: string): void {
  if (!body.startsWith(FIRST_LINE) || !auditedIn(body)) {
    throw new Error(
      `${file} needs "${FIRST_LINE}" as its start, and the lines "- Commit: <full hash>" and "- Viewpoints: <names>"`,
    );
  }
  const unscoped = partsOf(VIEWPOINTS.exec(body)![1]).filter((part) => !SCOPED.test(part));
  if (unscoped.length > 0) {
    throw new Error(
      `${file} needs "(whole)", "(changed since <hash>)" or "(only <items>)" after each viewpoint: ${unscoped.join(", ")}`,
    );
  }
  console.log(sendToGitHub(shell, `issues/${ISSUE}/comments`, ["-F", `body=@${file}`]));
}

export function main(
  args: string[],
  shell: Shell,
  readFile = (path: string) => readFileSync(path, "utf8"),
): number {
  const parsed = readArgs(
    {},
    ({ positionals: [action, ...rest] }) =>
      action === "read" || (action === "post" && rest.length === 1),
    args,
  );
  if ("help" in parsed) return showUsage(USAGE, parsed);
  const [action, ...rest] = parsed.positionals;
  try {
    if (action === "read") return read(shell, rest) ? 0 : 1;
    post(shell, rest[0], readFile(rest[0]));
    return 0;
  } catch (error) {
    printFailure(error);
    return 1;
  }
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
