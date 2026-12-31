import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { numbersOf } from "./audit/scripts/item-numbers.ts";

const root = new URL("../../", import.meta.url);
const skills = readdirSync(new URL(".agents/skills/", root), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

const read = (skill: string) =>
  readFileSync(new URL(`.agents/skills/${skill}/SKILL.md`, root), "utf8");

it("どのスキルのフォルダも拾う", () => {
  expect(skills).toEqual(expect.arrayContaining(["audit", "work-issue"]));
});

describe.each(skills)("スキル %s", (skill) => {
  // 名前が違うと、Agent Skills の決まりに合わず、読み込まない道具がある
  it("SKILL.md の name は、フォルダの名前と同じ", () => {
    expect(read(skill)).toMatch(new RegExp(`^---\\nname: ${skill}\\n`));
  });

  it("Claude Code が読む .claude/skills/ からも、同じスキルが見つかる", () => {
    const real = (dir: string) => realpathSync(new URL(`${dir}/skills/${skill}`, root));
    expect(real(".claude")).toBe(real(".agents"));
  });
});

// 監査はトークンを多く使い、issue を立てるため、エージェントが自分で始めないようにする
it.each(skills.filter((skill) => skill.startsWith("audit")))(
  "監査のスキル %s は、人だけが始められる",
  (skill) => {
    expect(read(skill)).toMatch(/^disable-model-invocation: true$/m);
  },
);

// 監査の専門家(audit-<観点>/)
const specialists = skills.filter((skill) => skill.startsWith("audit-"));

it("監査の入口(audit)は、ある専門家を全部挙げている", () => {
  const listed = [...read("audit").matchAll(/^  - `([^`]+)`: /gm)].map(
    ([, name]) => `audit-${name}`,
  );
  expect(listed.toSorted()).toEqual(specialists.toSorted());
});

// 項目の番号の形をした、Cloudflare のものの名前
const CLOUDFLARE = ["D1", "R2"];

// 書く人もレビューも監査も読む、詳しい決まり。観点ごとに1つのファイル
const criteria = new URL(".agents/criteria/", root);
const viewpoints = specialists.map((skill) => skill.replace("audit-", ""));

it("基準は、専門家ごとに1つずつある", () => {
  expect(readdirSync(criteria).toSorted()).toEqual(viewpoints.map((name) => `${name}.md`));
});

// 書く人とレビューは、同じスクリプトで項目を選ぶ。どの見出しと番号を選ぶかは、groups.test.ts が確かめる
it.each([
  ["work-issue", "node .claude/skills/review-pr/scripts/what-to-read.ts --files "],
  ["review-pr", "node .claude/skills/review-pr/scripts/what-to-read.ts`"],
])("スキル %s は、基準から項目を選ぶスクリプトを動かす", (skill, command) => {
  expect(read(skill)).toContain(command);
});

it.each(viewpoints)("監査の専門家 %s は、その基準を読む", (viewpoint) => {
  expect(read(`audit-${viewpoint}`)).toContain(`](../../criteria/${viewpoint}.md)`);
});

// スキルだけにある決まりは、書く人にもレビューにも届かない。left-out.md の番号は、決まりにしなかったもの
it("スキルの文書は、番号の付いた決まりを持たない", () => {
  const pages = readdirSync(new URL(".agents/skills/", root), {
    recursive: true,
    encoding: "utf8",
  }).filter((path) => path.endsWith(".md") && !path.endsWith("/left-out.md"));
  const numbered = pages.flatMap((path) =>
    readFileSync(new URL(`.agents/skills/${path}`, root), "utf8")
      .split("\n")
      .filter((line) => numbersOf(line.trimStart()).some((number) => !CLOUDFLARE.includes(number)))
      .map((line) => `${path}: ${line}`),
  );
  expect(pages).toContain("work-issue/SKILL.md");
  expect(numbered).toEqual([]);
});

// what-to-read.ts は、項目のない見出しを出さない。そこにある文は、書く人にもレビューにも届かない
it("基準の文は、どれも、題のすぐ下か、項目のある見出しの下にある", () => {
  const files = readdirSync(criteria, { recursive: true, encoding: "utf8" }).filter((path) =>
    path.endsWith(".md"),
  );
  const unprinted = files.flatMap((path) =>
    readFileSync(new URL(path, criteria), "utf8")
      .split(/^#+ /m)
      // 初めの見出しの前(空)と、題
      .slice(2)
      .map((part) => part.split("\n").filter((line) => line !== ""))
      .filter((lines) => lines.length > 1 && !lines.some((line) => line.startsWith("- ")))
      .map(([heading]) => `${path}: ${heading}`),
  );
  expect(files).toContain("tests.md");
  expect(unprinted).toEqual([]);
});

describe.each(viewpoints)("基準 %s", (viewpoint) => {
  const path = `${viewpoint}.md`;
  const items = readFileSync(new URL(path, criteria), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("- "))
    // 番号で始まらない行は、行のまま残し、下で落とす
    .map((line) => /^- \*\*([\w.]+(?:, [\w.]+)*)\*\*/.exec(line)?.[1].split(", ") ?? [line]);

  it("どの項目も番号で始まり、同じ番号は2つない", () => {
    const numbers = items.flat();
    expect(numbers.filter((number) => !/^(?:\d+(?:\.\d+)+|[A-Z]\d+)$/.test(number))).toEqual([]);
    expect(numbers.filter((number, i) => numbers.indexOf(number) !== i)).toEqual([]);
  });

  it("基準と、その専門家の文書が挙げる項目は、どれも基準にある", () => {
    const own = new Set(items.flat().filter((number) => /^[A-Z]/.test(number)));
    const letters = new Set([...own].map((number) => number[0]));
    const folder = new URL(`.agents/skills/audit-${viewpoint}/`, root);
    const pages = readdirSync(folder)
      .filter((name) => name.endsWith(".md"))
      .map((name) => new URL(name, folder));
    const mentioned = [new URL(path, criteria), ...pages]
      .flatMap((page) => readFileSync(page, "utf8").match(/\b[A-Z]\d+\b/g) ?? [])
      .filter((number) => letters.has(number[0] ?? "") && !CLOUDFLARE.includes(number));
    expect(mentioned.filter((number) => !own.has(number))).toEqual([]);
  });
});
