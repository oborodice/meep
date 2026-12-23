import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const skills = readdirSync(new URL(".agents/skills/", root), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

const read = (skill: string) =>
  readFileSync(new URL(`.agents/skills/${skill}/SKILL.md`, root), "utf8");
// SKILL.md が `node <道のり>.ts` と書くスクリプト
const commandsOf = (text: string) =>
  [...text.matchAll(/`node ([^\s`]+\.ts)/g)].map(([, path]) => path ?? "");

it("どのスキルのフォルダも拾い、SKILL.md の中から、node で動かすスクリプトを拾う", () => {
  expect(skills).toEqual(expect.arrayContaining(["audit", "work-issue"]));
  expect(commandsOf(read("work-issue"))).toContain(".claude/skills/work-issue/scripts/publish.ts");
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

  it("SKILL.md に書いたスクリプトは、書いてあるとおりに、リポジトリの一番上から見つかる", () => {
    const missing = commandsOf(read(skill)).filter((path) => !existsSync(new URL(path, root)));
    expect(missing).toEqual([]);
  });
});

// 監査はトークンを多く使い、issue を立てるため、エージェントが自分で始めないようにする
it.each(skills.filter((skill) => skill.startsWith("audit")))(
  "監査のスキル %s は、人だけが始められる",
  (skill) => {
    expect(read(skill)).toMatch(/^disable-model-invocation: true$/m);
  },
);
