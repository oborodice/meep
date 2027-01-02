import { beforeEach, describe, expect, it, vi } from "vitest";
import { WRONG_ARGS } from "../../working-rules/scripts/args.ts";
import type { Shell } from "../../working-rules/scripts/shell.ts";
import { TRUNK } from "../../working-rules/scripts/test/default-branch.ts";
import { fakeShell } from "../../working-rules/scripts/test/fake-shell.ts";
import { main } from "./github-settings.ts";

const REPO = "gh api repos/{owner}/{repo}";
const LISTS = "gh api --paginate --slurp repos/{owner}/{repo}";
const RULESET = {
  id: 7,
  name: "main",
  target: "branch",
  enforcement: "active",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
  rules: [{ type: "deletion" }, { type: "non_fast_forward" }],
  bypass_actors: [],
};
const ALERT = {
  number: 3,
  created_at: "2026-01-02T03:04:05Z",
  dependency: { package: { name: "pkg-x" }, scope: "runtime", relationship: "direct" },
  security_advisory: { ghsa_id: "GHSA-x", summary: "Reads too much" },
  security_vulnerability: {
    severity: "high",
    vulnerable_version_range: "< 2.0.0",
    first_patched_version: { identifier: "2.0.0" },
  },
};

// どの設定も読める答え。fakeShell は初めに当たるものを使うため、短い REPO だけのものは最後に置く
function answers(changed: Record<string, unknown> = {}): Record<string, string> {
  const all: Record<string, unknown> = {
    [`${LISTS}/rulesets`]: [[RULESET, { ...RULESET, id: 8, target: "tag" }]],
    [`${LISTS}/dependabot/alerts`]: [[]],
    [`${REPO}/rulesets/7`]: RULESET,
    [`${REPO}/rulesets/8`]: { ...RULESET, id: 8, target: "tag" },
    [`${REPO}/branches/main/protection`]: { enforce_admins: true },
    [`${REPO}/immutable-releases`]: { enabled: true },
    [`${REPO}/actions/permissions/selected-actions`]: { patterns_allowed: ["a/*"] },
    [`${REPO}/actions/permissions/workflow`]: { default_workflow_permissions: "read" },
    [`${REPO}/actions/permissions/fork-pr-contributor-approval`]: { approval_policy: "all" },
    [`${REPO}/actions/permissions`]: { allowed_actions: "all" },
    [`${REPO}/vulnerability-alerts`]: null,
    [`${REPO}/private-vulnerability-reporting`]: { enabled: true },
    [REPO]: { security_and_analysis: { secret_scanning: { status: "enabled" } } },
    ...changed,
  };
  return Object.fromEntries(
    Object.entries(all).map(([start, value]) => [
      start,
      value === null ? "" : JSON.stringify(value),
    ]),
  );
}

// command だけが、gh の理由 reason で失敗する
function failing(command: string, reason: string): Shell {
  const shell = fakeShell([], answers());
  const { read } = shell;
  shell.read = (name, args, cwd) => {
    if ([name, ...args].join(" ") !== command) return read(name, args, cwd);
    throw new Error(`Command failed: ${command}\ngh: ${reason} (HTTP 404)`);
  };
  return shell;
}

let printed: string[];
beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("設定", () => {
  it("どの設定も、名前と GitHub の答えを並べ、全部読めれば 0 で終わる", () => {
    expect(main([], fakeShell([], answers()))).toBe(0);
    const conditions = JSON.stringify(RULESET.conditions);
    const rules = ['  rule: {"type":"deletion"}', '  rule: {"type":"non_fast_forward"}'];
    expect(printed).toEqual([
      `rulesets/7: {"name":"main","target":"branch","enforcement":"active","conditions":${conditions}}`,
      ...rules,
      "  bypass_actors: []",
      `rulesets/8: {"name":"main","target":"tag","enforcement":"active","conditions":${conditions}}`,
      ...rules,
      "  bypass_actors: []",
      'branches/main/protection: {"enforce_admins":true}',
      'immutable-releases: {"enabled":true}',
      'actions/permissions: {"allowed_actions":"all"}',
      'actions/permissions/workflow: {"default_workflow_permissions":"read"}',
      'actions/permissions/fork-pr-contributor-approval: {"approval_policy":"all"}',
      "vulnerability-alerts: on",
      'private-vulnerability-reporting: {"enabled":true}',
      'security_and_analysis: {"secret_scanning":{"status":"enabled"}}',
      "open Dependabot alerts: 0",
    ]);
  });

  it("既定のブランチが main でなければ、その守りを読む", () => {
    const path = "branches/trunk/protection";
    const shell = fakeShell([], {
      ...TRUNK,
      [`${REPO}/${path}`]: JSON.stringify({ enforce_admins: false }),
      ...answers(),
    });
    expect(main([], shell)).toBe(0);
    expect(printed).toContain(`${path}: {"enforce_admins":false}`);
  });

  it.each([
    ["ブランチ", "branch", { ...RULESET, target: "tag" }],
    ["タグ", "tag", RULESET],
  ])("%sの ruleset がなければ、ないと出す", (_, target, only) => {
    const lists = { [`${LISTS}/rulesets`]: [[only]] };
    expect(main([], fakeShell([], answers(lists)))).toBe(0);
    expect(printed.filter((line) => line.endsWith(": none"))).toEqual([
      `rulesets for a ${target}: none`,
    ]);
  });

  it("使える Action を選んで許していれば、どれを許すかも出す", () => {
    const selected = { [`${REPO}/actions/permissions`]: { allowed_actions: "selected" } };
    expect(main([], fakeShell([], answers(selected)))).toBe(0);
    expect(printed).toContain('actions/permissions/selected-actions: {"patterns_allowed":["a/*"]}');
  });

  it.each([
    ["branches/main/protection", "Branch not protected"],
    ["vulnerability-alerts", "Vulnerability alerts are disabled."],
  ])("%s は、切ってあるという 404 なら、off と出す", (path, reason) => {
    expect(main([], failing(`${REPO}/${path}`, reason))).toBe(0);
    expect(printed).toContain(`${path}: off`);
  });
});

describe("読めなかったとき", () => {
  // 見る権利がないと、切ってある設定も、入っている設定も、同じ Not Found になる
  it.each([
    "branches/main/protection",
    "vulnerability-alerts",
    "private-vulnerability-reporting",
    "rulesets/7",
  ])("%s が Not Found なら、読めないと出し、続きを読んで 1 で終わる", (path) => {
    expect(main([], failing(`${REPO}/${path}`, "Not Found"))).toBe(1);
    expect(printed).toContain(`${path}: can't be read (gh: Not Found (HTTP 404))`);
    expect(printed.at(-1)).toBe("open Dependabot alerts: 0");
  });

  it.each([
    ["rulesets", "rulesets?per_page=100"],
    ["open Dependabot alerts", "dependabot/alerts?state=open&per_page=100"],
  ])("%s の一覧を読めなければ、ないとは言わずに、読めないと出す", (name, path) => {
    expect(main([], failing(`${LISTS}/${path}`, "Not Found"))).toBe(1);
    expect(printed.filter((line) => line.startsWith(name))).toEqual([
      `${name}: can't be read (gh: Not Found (HTTP 404))`,
    ]);
  });

  it("権利が足りずに、答えから抜けている項目も、読めないと出す", () => {
    const { bypass_actors: _, ...partial } = RULESET;
    const shell = fakeShell([], answers({ [`${REPO}/rulesets/7`]: partial, [REPO]: {} }));
    expect(main([], shell)).toBe(1);
    expect(printed).toContain("  bypass_actors: can't be read (not in the answer)");
    expect(printed).toContain("security_and_analysis: can't be read (not in the answer)");
  });
});

describe("Dependabot の知らせ", () => {
  it("何がどの版で直ったかと、アプリに入るものか(scope)を出す", () => {
    const lists = { [`${LISTS}/dependabot/alerts`]: [[ALERT]] };
    expect(main([], fakeShell([], answers(lists)))).toBe(0);
    expect(printed.slice(-3)).toEqual([
      "open Dependabot alerts: 1",
      "  #3 pkg-x: Reads too much (GHSA-x)",
      "    high; runtime; direct; affected < 2.0.0; fixed in 2.0.0; open since 2026-01-02",
    ]);
  });

  it("直した版がない・分からない項目は、そう出す", () => {
    const alert = {
      ...ALERT,
      dependency: { package: { name: "pkg-x" }, scope: null },
      security_vulnerability: { ...ALERT.security_vulnerability, first_patched_version: null },
    };
    const lists = { [`${LISTS}/dependabot/alerts`]: [[alert]] };
    expect(main([], fakeShell([], answers(lists)))).toBe(0);
    expect(printed.at(-1)).toMatch(/unknown scope; unknown relationship; .*fixed in no version/);
  });
});

it.each([[["main"]], [["--all"]]])("引数が %j なら、何も読まずに、使い方を出して終わる", (args) => {
  const shell = fakeShell([]);
  expect(main(args, shell)).toBe(WRONG_ARGS);
  expect(shell.ran).toEqual([]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining("usage: node "));
});
