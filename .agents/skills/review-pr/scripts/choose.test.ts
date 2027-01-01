import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readSource } from "../../audit/scripts/code/code-files.ts";
import { allViewpoints } from "../../audit/scripts/criteria.ts";
import {
  chosenBy,
  countItems,
  type Group,
  groupsForChanges,
  groupsOf,
  ITEMS_AT_A_TIME,
  listsFor,
  partsFor,
} from "./choose.ts";

describe("listsFor", () => {
  const ALL = ["Tests", "Code", "Docs and wording"];

  it.each([
    ["文書(スキルのものも)だけなら、文書の一覧だけ", ["a.md", "b/SKILL.md"], ["Docs and wording"]],
    ["テストだけでも、3つとも", ["a.test.ts"], ALL],
    ["文書とコードなら、3つとも", ["a.md", "a.ts"], ALL],
  ])("%s", (_, paths, lists) => {
    expect(listsFor(paths)).toEqual(lists);
  });

  it("一覧の名前は、docs/REVIEWING.md の見出し", () => {
    const headings = readFileSync("docs/REVIEWING.md", "utf8").split("\n");
    expect(headings).toEqual(expect.arrayContaining(ALL.map((list) => `## ${list}`)));
  });
});

describe("groupsForChanges", () => {
  // 観点の名前は本物で、中身は、どの観点も同じ
  const read = (text: string) =>
    groupsForChanges((path) => {
      if (/\/criteria\/\w+\.md$/.test(path)) return text;
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }).filter(({ viewpoint }) => viewpoint === "bugs");

  it("監査だけの印のある項目と、それしかない見出しを除く。文の途中で印に触れる項目は残す", () => {
    const other = "- **B2**: Each mark, such as [audit: a reason], is right.";
    const text = `# T

## Some

Look.

- **B1**: [audit: the list Code] a
${other}
- **B3** (Tool): [audit: the list Code] c

## None

- **B4, 1.2.3**: [audit: only names other rules] d`;
    expect(read(text)).toEqual([
      { viewpoint: "bugs", heading: "Some", section: { intro: ["Look."], items: [other] } },
    ]);
  });

  it("どの観点も、印のない項目を1つは持つ", () => {
    const found = new Set(groupsForChanges(readSource).map(({ viewpoint }) => viewpoint));
    expect(found).toContain("docs");
    expect([...found]).toEqual(allViewpoints());
  });
});

it("groupsOf は、監査だけが見る項目も返す", () => {
  const text = "# T\n\n## Some\n\n- **B1**: [audit: the list Code] a\n- **B2**: b";
  const readFile = (path: string) => (path.endsWith("criteria/bugs.md") ? text : "");
  expect(countItems(groupsOf("bugs", readFile))).toBe(2);
});

const group = (heading: string, count = 1): Group => ({
  viewpoint: "bugs",
  heading,
  section: { intro: [], items: Array.from({ length: count }, (_, i) => `- **B${i}**: a`) },
});

describe("chosenBy", () => {
  const groups = ["Timing", "Part 1: images", "Words"].map((heading) => group(heading));
  const ANSWERS = [
    "bugs, Timing: no, nothing waits",
    "bugs, Part 1: images: yes",
    "bugs, Words: yes",
  ];

  it("yes と答えた見出しを、答えの順ではなく、基準の順で返す。わけの付いた yes も、空の行も読む", () => {
    const answers = `  ${ANSWERS[2]}, a new text\n\n${ANSWERS[1]}\n${ANSWERS[0]}\n`;
    expect(chosenBy(answers, groups)).toEqual([groups[1], groups[2]]);
  });

  it.each([
    ["答えがない", [], "Timing"],
    ["わけのない no", ["bugs, Timing: no"], "Timing"],
    ["yes でも no でもない", ["bugs, Timing: maybe"], "Timing"],
    ["2度答えた", [ANSWERS[0], "bugs, Timing: yes"], "Timing"],
  ])("%s見出しがあれば、その名前を言って投げる", (_, lines, heading) => {
    const answers = [...lines, ...ANSWERS.slice(1)].join("\n");
    expect(() => chosenBy(answers, groups)).toThrow(
      new RegExp(`^not answered once with "yes" or "no, <reason>": bugs, ${heading}$`),
    );
  });

  it("ない見出しへの答えと、答えていない見出しを、全部言って投げる", () => {
    expect(() => chosenBy("sync, Timing: yes\nbugs, Words: yes", groups)).toThrow(
      /bugs, Timing\n.*bugs, Part 1: images\nnot the answer to a heading: sync, Timing: yes$/,
    );
  });
});

describe("partsFor", () => {
  const LISTS: Parameters<typeof partsFor>[0] = ["Tests", "Code"];

  it("項目が上限までなら、一覧と項目の全部を1つにする", () => {
    const groups = [group("A", ITEMS_AT_A_TIME - 1), group("B")];
    expect(partsFor(LISTS, groups)).toEqual([{ name: "all", lists: LISTS, groups }]);
  });

  it("関わる見出しがなくても、一覧は残る", () => {
    expect(partsFor(LISTS, [])).toEqual([{ name: "all", lists: LISTS, groups: [] }]);
  });

  it("上限を超えれば、一覧と、並びの順のまま、数をそろえて分けた項目にする", () => {
    const groups = [
      group("A", ITEMS_AT_A_TIME / 2),
      group("B", ITEMS_AT_A_TIME / 10),
      group("C", ITEMS_AT_A_TIME / 10),
      group("D", ITEMS_AT_A_TIME / 2),
    ];
    expect(partsFor(LISTS, groups)).toEqual([
      { name: "lists", lists: LISTS, groups: [] },
      { name: "criteria-1", lists: [], groups: groups.slice(0, 2) },
      { name: "criteria-2", lists: [], groups: groups.slice(2) },
    ]);
  });

  it.each([2, 3, 5])(
    "項目が上限の約%d倍なら、それだけの組に分け、見出し1つ分より多くは超えない",
    (times) => {
      const size = 9;
      const groups = Array.from({ length: Math.floor((ITEMS_AT_A_TIME * times) / size) }, (_, i) =>
        group(`${i}`, size),
      );
      const parts = partsFor(LISTS, groups).slice(1);
      expect(parts).toHaveLength(times);
      expect(parts.flatMap((part) => part.groups)).toEqual(groups);
      for (const part of parts) {
        expect(countItems(part.groups)).toBeLessThanOrEqual(ITEMS_AT_A_TIME + size);
      }
    },
  );
});
