import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url);
const skill = readFileSync(new URL("SKILL.md", import.meta.url), "utf8");
// SKILL.md が `node <道のり>.ts` と書くスクリプト
const commands = [...skill.matchAll(/`node ([^\s`]+\.ts)/g)].map(([, path]) => path ?? "");

describe("SKILL.md に書いたスクリプト", () => {
  it("SKILL.md の中から、node で動かすスクリプトを拾う", () => {
    expect(commands).toContain(".claude/skills/work-issue/scripts/publish.ts");
  });

  it.each([...new Set(commands)])(
    "%s は、書いてあるとおりに、リポジトリの一番上から見つかる",
    (path) => {
      expect(existsSync(new URL(path, root))).toBe(true);
    },
  );
});
