// CI の結果(checks)を待つテストで使う、gh への頼み方とその答え、間の偽物
import type { Ci } from "../wait-for-checks.ts";

// 必須の checks を決めてある CI と、決めていない CI、CI のないプロジェクト
export const CI: Ci = ["static", "test"];
export const UNNAMED_CI: Ci = "all";
export const NO_CI: Ci = "none";

export const HEAD = "fed987";
export const CHECKS = `gh api repos/{owner}/{repo}/commits/${HEAD}/check-runs?per_page=100 --paginate --jq .check_runs[] | {id, name, status, conclusion, url: .html_url}`;
export const JOB = "https://github.com/owner/repo/actions/runs/9/job";

// 終わった check。conclusion が null なら、まだ動いている
export const check = (id: number, name: string, conclusion: string | null = "success") => ({
  id,
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  url: `${JOB}/${id}`,
});
// gh は、check を1行に1つずつ出す
export const listed = (...checks: object[]) =>
  checks.map((each) => JSON.stringify(each)).join("\n");
export const PASSED = listed(check(1, "static"), check(2, "test"));

// 間を置く代わりに、置いたことを覚える
export function fakePause(ran: string[]) {
  return async () => void ran.push("(pause)");
}
