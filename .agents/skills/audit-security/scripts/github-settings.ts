// このリポジトリの GitHub での設定と、開いている Dependabot の知らせを、読んで並べる。合っているかは決めない(.agents/skills/criteria/stack/security.md の M14、.agents/skills/criteria/security.md の 15.1.1)
import { readArgs, showUsage } from "../../working-rules/scripts/args.ts";
import { realShell, type Shell } from "../../working-rules/scripts/shell.ts";
import { readApi, readWholeList, type Answer } from "./github-api.ts";

const USAGE = `usage: node <skills>/audit-security/scripts/github-settings.ts
Prints the repository's settings on GitHub and its open Dependabot alerts. Reads only.
Exits with 1 when something can't be read, and says what.`;

const REPO = "repos/{owner}/{repo}";
// main の昔からの守り(ruleset とは別にある)
const MAIN_PROTECTION = "branches/main/protection";
const ALERTS = "vulnerability-alerts";
// 切ってあることを、GitHub が 404 で答える設定と、その文言。見る権利がないときの 404 は、文言が Not Found になる
const OFF_MESSAGES: Record<string, string> = {
  [MAIN_PROTECTION]: "Branch not protected",
  [ALERTS]: "Vulnerability alerts are disabled",
};

interface Ruleset {
  id: number;
  name: string;
  target: string;
  enforcement: string;
  conditions?: unknown;
  rules?: unknown[];
  // 見る権利がないと、付いてこない
  bypass_actors?: unknown[];
}

// 出すところだけ
interface Alert {
  number: number;
  created_at: string;
  dependency: { package: { name: string }; scope: string | null; relationship?: string };
  security_advisory: { ghsa_id: string; summary: string };
  security_vulnerability: {
    severity: string;
    vulnerable_version_range: string;
    first_patched_version: { identifier: string } | null;
  };
}

// 名前と値を1行ずつ出す。読めないものがあったかを覚えておく
class Report {
  complete = true;

  line(name: string, value: unknown): void {
    console.log(`${name}: ${typeof value === "string" ? value : JSON.stringify(value)}`);
  }

  unreadable(name: string, problem: string): void {
    this.complete = false;
    this.line(name, `can't be read (${problem})`);
  }

  // 読めたら print に渡す
  show<T>(name: string, answer: Answer<T>, print: (value: T) => void): void {
    if ("problem" in answer) this.unreadable(name, answer.problem);
    else print(answer.value);
  }

  // 権利が足りないと、答えから抜ける項目
  field(name: string, value: unknown): void {
    if (value === undefined) this.unreadable(name, "not in the answer");
    else this.line(name, value);
  }
}

// 設定1つを、GitHub の答えのまま出す。中身のない答えは、入っているという意味
function printSetting<T>(shell: Shell, report: Report, path: string): Answer<T> {
  const answer = readApi<T>(shell, `${REPO}/${path}`);
  const off = OFF_MESSAGES[path];
  if ("problem" in answer && off && answer.problem.includes(off)) report.line(path, "off");
  else report.show(path, answer, (value) => report.line(path, value ?? "on"));
  return answer;
}

function printRulesets(shell: Shell, report: Report): void {
  const list = readWholeList<Ruleset>(shell, `${REPO}/rulesets?per_page=100`);
  report.show("rulesets", list, (rulesets) => {
    // ないことは、並べた中からは見えないため、言葉で出す
    for (const target of ["branch", "tag"]) {
      if (!rulesets.some((ruleset) => ruleset.target === target)) {
        report.line(`rulesets for a ${target}`, "none");
      }
    }
    // 決まりの中身は、1つずつ読まないと付いてこない
    for (const { id } of rulesets) {
      const path = `rulesets/${id}`;
      report.show(path, readApi<Ruleset>(shell, `${REPO}/${path}`), (ruleset) => {
        const { name, target, enforcement, conditions, rules = [], bypass_actors } = ruleset;
        report.line(path, { name, target, enforcement, conditions });
        for (const rule of rules) report.line("  rule", rule);
        report.field("  bypass_actors", bypass_actors);
      });
    }
  });
}

function printAlerts(shell: Shell, report: Report): void {
  const name = "open Dependabot alerts";
  const list = readWholeList<Alert>(shell, `${REPO}/dependabot/alerts?state=open&per_page=100`);
  report.show(name, list, (alerts) => {
    report.line(name, alerts.length);
    for (const alert of alerts) {
      const { dependency, security_advisory: advisory, security_vulnerability: flaw } = alert;
      const facts = [
        flaw.severity,
        dependency.scope ?? "unknown scope",
        dependency.relationship ?? "unknown relationship",
        `affected ${flaw.vulnerable_version_range}`,
        `fixed in ${flaw.first_patched_version?.identifier ?? "no version"}`,
        `open since ${alert.created_at.slice(0, 10)}`,
      ];
      report.line(
        `  #${alert.number} ${dependency.package.name}`,
        `${advisory.summary} (${advisory.ghsa_id})`,
      );
      console.log(`    ${facts.join("; ")}`);
    }
  });
}

// 全部読めたかを返す
function printSettings(shell: Shell): boolean {
  const report = new Report();
  printRulesets(shell, report);
  printSetting(shell, report, MAIN_PROTECTION);
  printSetting(shell, report, "immutable-releases");
  const actions = printSetting<{ allowed_actions?: string }>(shell, report, "actions/permissions");
  // どれを許すかは、選んで許しているときだけある
  if ("value" in actions && actions.value.allowed_actions === "selected") {
    printSetting(shell, report, "actions/permissions/selected-actions");
  }
  printSetting(shell, report, "actions/permissions/workflow");
  printSetting(shell, report, "actions/permissions/fork-pr-contributor-approval");
  printSetting(shell, report, ALERTS);
  printSetting(shell, report, "private-vulnerability-reporting");
  const security = "security_and_analysis";
  report.show(security, readApi<{ [security]?: unknown }>(shell, REPO), (repository) =>
    report.field(security, repository[security]),
  );
  printAlerts(shell, report);
  return report.complete;
}

// 終わりの番号を返す
export function main(args: string[], shell: Shell): number {
  const read = readArgs({}, ({ positionals }) => positionals.length === 0, args);
  if ("help" in read) return showUsage(USAGE, read);
  return printSettings(shell) ? 0 : 1;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2), realShell);
