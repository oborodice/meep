// 監査の記録(1回ごとに、1つの閉じた issue)を、読み、残す
import { readFileSync } from "node:fs";
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { failureText, printFailure } from "../../working-rules/scripts/failure.ts";
import { readList } from "../../working-rules/scripts/github-list.ts";
import { sendToGitHub } from "../../working-rules/scripts/github-send.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";

const USAGE = `usage: node <skills>/audit/scripts/records.ts read [<viewpoint>…]
       node <skills>/audit/scripts/records.ts post <file>
A record is a closed issue with the title "Audit record: <date>", such as "Audit record: 2026-12-24".
read prints the records, oldest first, then for each viewpoint the commit it was last
audited at and, when that audit saw only what had changed, the commit of the last one that saw everything. It leaves out audits of a few items.
post opens an issue for the record in <file>, with the file's first line as the title, and closes it at
once, unless a later read couldn't make sense of it.`;
const TITLE = /^Audit record: \d{4}-\d{2}-\d{2}$/;
const TITLE_START = "Audit record: ";
// GitHub は、PR も issue の一覧に入れて返す
const RECORDS =
  `.[] | select(.pull_request == null and (.title | startswith("${TITLE_START}"))) | ` +
  "{number, title, body, association: .author_association, url: .html_url}";
const VIEWPOINTS = /^- Viewpoints: (.+)$/m;
// 誰でも issue を開けるので、記録として読むのは、この立場の人のものだけ
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];

interface Issue {
  number: number;
  title: string;
  // 空なら null
  body: string | null;
  association: string;
  url: string;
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

// 古い順に。同じ日のものは、開いた順
function readRecords(shell: Shell): Issue[] {
  return readList<Issue>(shell, "issues?state=all&per_page=100", RECORDS)
    .filter(({ association, title }) => TRUSTED.includes(association) && TITLE.test(title))
    .toSorted((a, b) => a.title.localeCompare(b.title) || a.number - b.number);
}

// 読めない記録があれば、そう伝えて false を返す
function read(shell: Shell, viewpoints: string[]): boolean {
  const records = readRecords(shell).map(({ title, url, body }) => {
    const text = body ?? "";
    return { title, url, text, audited: auditedIn(text) };
  });
  for (const { title, url, text } of records) console.log(`=== ${title} ${url}\n${text}\n`);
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
  const title = body.split(/\r?\n/, 1)[0].replace(/^# /, "");
  if (!body.startsWith("# ") || !TITLE.test(title) || !auditedIn(body)) {
    throw new Error(
      `${file} needs "# ${TITLE_START}<year>-<month>-<day>" as its first line, and the lines "- Commit: <full hash>" and "- Viewpoints: <names>"`,
    );
  }
  const unscoped = partsOf(VIEWPOINTS.exec(body)![1]).filter((part) => !SCOPED.test(part));
  if (unscoped.length > 0) {
    throw new Error(
      `${file} needs "(whole)", "(changed since <hash>)" or "(only <items>)" after each viewpoint: ${unscoped.join(", ")}`,
    );
  }
  const url = sendToGitHub(shell, "issues", ["-F", `body=@${file}`, "-f", `title=${title}`]);
  console.log(url);
  const number = url.split("/").at(-1)!;
  try {
    sendToGitHub(shell, `issues/${number}`, ["-X", "PATCH", "-f", "state=closed"]);
  } catch (error) {
    throw new Error(
      `the record is on #${number}, but that issue is still open: close it, and don't post the record again\n${failureText(error)}`,
      { cause: error },
    );
  }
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
