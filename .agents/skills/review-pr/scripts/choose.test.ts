import { describe, expect, it } from "vitest";
import { readSource } from "../../audit/scripts/code/code-files.ts";
import { allViewpoints } from "../../audit/scripts/criteria.ts";
import {
  chosenBy,
  countItems,
  FOR_EVERY_CHANGE,
  type Group,
  groupsForChanges,
  groupsOf,
  ITEMS_AT_A_TIME,
  isForEveryChange,
  partsFor,
  titleOf,
} from "./choose.ts";

// 見出しの名前が変わると、その項目は、答えを聞くほうに入り、どの変更にも届くとは限らなくなる
it("どの変更にも当てる見出しは、どれも、変更に当てる基準にある", () => {
  const found = groupsForChanges(readSource).filter(isForEveryChange).map(titleOf);
  expect(found.toSorted()).toEqual(FOR_EVERY_CHANGE.toSorted());
});

describe("groupsForChanges", () => {
  // 観点の名前は本物で、中身は、どの観点も同じ
  const read = (text: string) =>
    groupsForChanges((path) => {
      if (/\/skills\/criteria\/\w+\.md$/.test(path)) return text;
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }).filter(({ viewpoint }) => viewpoint === "bugs");

  it("監査だけの印のある項目と、それしかない見出しを除く。文の途中で印に触れる項目は残す", () => {
    const other = "- **B2**: Each mark, such as [audit: a reason], is right.";
    const text = `# T

## Some

Look.

- **B1**: [audit: only for audits] a
${other}
- **B3** (Tool): [audit: only for audits] c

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
  const text = "# T\n\n## Some\n\n- **B1**: [audit: only for audits] a\n- **B2**: b";
  const readFile = (path: string) => (path.endsWith("skills/criteria/bugs.md") ? text : "");
  expect(countItems(groupsOf("bugs", readFile))).toBe(2);
});

const group = (heading: string, count = 1): Group => ({
  viewpoint: "bugs",
  heading,
  section: { intro: [], items: Array.from({ length: count }, (_, i) => `- **B${i}**: a`) },
});

const ALWAYS: Group = { ...group("Every change", 2), viewpoint: "docs" };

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

  it("どの変更にも当てる見出しは、答えを聞かずに、基準の順で返す。答えがあれば、投げる", () => {
    const all = [groups[0], ALWAYS, ...groups.slice(1)];
    expect(chosenBy(ANSWERS.join("\n"), all)).toEqual([ALWAYS, groups[1], groups[2]]);
    expect(() => chosenBy([...ANSWERS, "docs, Every change: yes"].join("\n"), all)).toThrow(
      /^not the answer to a heading: docs, Every change: yes$/,
    );
  });

  it("ない見出しへの答えと、答えていない見出しを、全部言って投げる", () => {
    expect(() => chosenBy("sync, Timing: yes\nbugs, Words: yes", groups)).toThrow(
      /bugs, Timing\n.*bugs, Part 1: images\nnot the answer to a heading: sync, Timing: yes$/,
    );
  });
});

describe("partsFor", () => {
  it("項目が上限までなら、全部を1つにする", () => {
    const groups = [group("A", ITEMS_AT_A_TIME - 3), ALWAYS, group("B")];
    expect(partsFor(groups)).toEqual([{ name: "all", groups }]);
  });

  it("どの変更にも当てるものも数えて、上限を1つでも超えれば、分ける", () => {
    const rest = [group("A", ITEMS_AT_A_TIME - 3), group("B", 2)];
    expect(partsFor([...rest, ALWAYS])).toEqual([
      { name: "every-change", groups: [ALWAYS] },
      { name: "criteria-1", groups: rest },
    ]);
  });

  it("上限を超えれば、どの変更にも当てるものと、並びの順のまま、数をそろえて分けた残りにする", () => {
    const groups = [
      group("A", ITEMS_AT_A_TIME / 2),
      group("B", ITEMS_AT_A_TIME / 10),
      group("C", ITEMS_AT_A_TIME / 10),
      group("D", ITEMS_AT_A_TIME / 2),
    ];
    expect(partsFor([groups[0], ALWAYS, ...groups.slice(1)])).toEqual([
      { name: "every-change", groups: [ALWAYS] },
      { name: "criteria-1", groups: groups.slice(0, 2) },
      { name: "criteria-2", groups: groups.slice(2) },
    ]);
  });

  it.each([2, 3, 5])(
    "項目が上限の約%d倍なら、それだけの組に分け、見出し1つ分より多くは超えない",
    (times) => {
      const size = 9;
      const groups = Array.from({ length: Math.floor((ITEMS_AT_A_TIME * times) / size) }, (_, i) =>
        group(`${i}`, size),
      );
      const parts = partsFor(groups).slice(1);
      expect(parts).toHaveLength(times);
      expect(parts.flatMap((part) => part.groups)).toEqual(groups);
      for (const part of parts) {
        expect(countItems(part.groups)).toBeLessThanOrEqual(ITEMS_AT_A_TIME + size);
      }
    },
  );
});
