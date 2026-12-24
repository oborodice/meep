// 監査の記録(1回ごとに、1つの issue に付けるコメント)を、読み、付ける
import { readFileSync } from "node:fs";
import { readArgs, showUsage } from "../../../../scripts/args.ts";
import { printFailure } from "../../../../scripts/failure.ts";
import { realShell, type Shell } from "../../../../scripts/shell.ts";

// 記録を付ける issue
const ISSUE = "178";
const USAGE = `usage: node .claude/skills/audit/scripts/records.ts read [<viewpoint>…]
       node .claude/skills/audit/scripts/records.ts post <file>
read prints the records on #${ISSUE}, oldest first, then for each viewpoint the commit it was last audited at.
post adds the record in <file> to #${ISSUE}, unless a later read couldn't make sense of it.`;
const FIRST_LINE = "# Audit record";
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
}

// どのコミットを、どの観点で見たか。書いてある行がなければ undefined
function auditedIn(body: string): Audited | undefined {
  const commit = /^- Commit: ([0-9a-f]{40})$/m.exec(body)?.[1];
  const viewpoints = /^- Viewpoints: (.+)$/m.exec(body)?.[1];
  if (!commit || !viewpoints) return undefined;
  // 「security (whole), sync (changed since …)」の、かっこの前の名前
  return { commit, viewpoints: viewpoints.split(",").map((part) => part.trim().split(" ")[0]) };
}

function readComments(shell: Shell): Comment[] {
  return shell
    .read("gh", [
      "api",
      `repos/{owner}/{repo}/issues/${ISSUE}/comments`,
      "--paginate",
      "--jq",
      ".[] | {association: .author_association, url: .html_url, body}",
    ])
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

// 読めない記録があれば、そう伝えて false を返す
function read(shell: Shell, viewpoints: string[]): boolean {
  const records = readComments(shell)
    .filter(({ association, body }) => TRUSTED.includes(association) && body.startsWith(FIRST_LINE))
    .map(({ url, body }) => ({ url, body, audited: auditedIn(body) }));
  for (const { url, body } of records) console.log(`=== ${url}\n${body}\n`);
  for (const viewpoint of viewpoints) {
    const last = records.findLast(({ audited }) => audited?.viewpoints.includes(viewpoint));
    console.log(
      last
        ? `${viewpoint}: last audited at ${last.audited?.commit}, ${last.url}`
        : `${viewpoint}: no record names it`,
    );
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
  console.log(shell.read("gh", ["issue", "comment", ISSUE, "--body-file", file]));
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
