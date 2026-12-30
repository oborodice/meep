import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { isTest } from "../../audit/scripts/code/code-files.ts";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import { GROUPS } from "./groups.ts";
import { isCommentLine } from "./change.ts";
import { sectionsOf } from "./choose.ts";

const criteriaFolder = new URL("../../../criteria/", import.meta.url);
const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trimEnd().split("\n");

// 「{a,b}.ts」を、「a.ts」と「b.ts」に分ける
function alternatives(glob: string): string[] {
  const [whole, inside] = /\{([^{}]*)\}/.exec(glob) ?? [];
  if (whole === undefined || inside === undefined) return [glob];
  return inside.split(",").flatMap((part) => alternatives(glob.replace(whole, part)));
}

it("基準のファイルが、全部載っている", () => {
  expect(Object.keys(GROUPS).map((viewpoint) => `${viewpoint}.md`)).toEqual(
    readdirSync(criteriaFolder).toSorted(),
  );
});

describe.each(Object.entries(GROUPS))("基準の %s", (viewpoint, headings) => {
  const criteria = sectionsOf(readFileSync(new URL(`${viewpoint}.md`, criteriaFolder), "utf8"));
  const globs = Object.values(headings).flatMap((triggers) =>
    triggers.flatMap(({ paths }) => paths.flatMap(alternatives)),
  );

  it("項目のある見出しが、同じ順に全部載っている", () => {
    expect(Object.keys(headings)).toEqual([...criteria.keys()]);
  });

  it("挙げている番号の項目は、どれも、その見出しの下にある", () => {
    const missing = Object.entries(headings).flatMap(([heading, triggers]) => {
      const numbers = (criteria.get(heading)?.items ?? []).flatMap(numbersOf);
      return triggers.flatMap(({ items = [] }) => items.filter((item) => !numbers.includes(item)));
    });
    expect(missing).toEqual([]);
  });

  it("挙げている場所には、どれも、レビューで見るファイルがある", () => {
    const reviewed = files.filter((file) => !isTest(file));
    expect(globs.filter((glob) => !reviewed.some((file) => matchesGlob(file, glob)))).toEqual([]);
  });

  // ファイルを下のフォルダに分けても、項目が黙って外れないように
  it("フォルダのコードを挙げる場所は、どれも、下のフォルダまで届く", () => {
    expect(globs.filter((glob) => /(?<!\*\*)\/\*(?:\.svelte)?(?:\.ts)?$/.test(glob))).toEqual([]);
  });

  it("挙げている行の形には、どれも、その場所のファイルに、コメントのほかに合う行がある", () => {
    const matching = (paths: string[], lines: RegExp) =>
      files
        .filter((file) => !isTest(file) && paths.some((glob) => matchesGlob(file, glob)))
        .some((file) =>
          readFileSync(file, "utf8")
            .split("\n")
            .some((line) => !isCommentLine(file, line) && lines.test(line)),
        );
    const patterns = Object.values(headings).flat();
    expect(patterns.filter(({ paths, lines }) => lines && !matching(paths, lines))).toEqual([]);
  });
});
