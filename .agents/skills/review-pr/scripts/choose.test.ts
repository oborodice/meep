import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import {
  countItems,
  type Group,
  type GroupTable,
  groupsFor,
  listsFor,
  MAX_DIFF_FOR_ONE,
  SPLIT_ITEMS_ABOVE,
  partsCovering,
  partsFor,
} from "./choose.ts";

const changed = (path: string, ...lines: string[]) => ({ path, lines });
const DOCUMENT = changed("docs/UI.md", "Text");
const SKILL = changed(".agents/skills/audit/SKILL.md", "Text");
const TEST = changed("worker/v1/memos.integration.test.ts", "expect(1)");
const CODE = changed("worker/v1/memos.ts", "return 1");

describe("listsFor", () => {
  it.each([
    ["文書(スキルのものも)だけなら、文書の一覧だけ", [DOCUMENT, SKILL], ["Docs and wording"]],
    ["テストだけでも、3つとも", [TEST], ["Tests", "Code", "Docs and wording"]],
    ["コードなら、3つとも", [CODE], ["Tests", "Code", "Docs and wording"]],
    ["文書とテストなら、3つとも", [DOCUMENT, TEST], ["Tests", "Code", "Docs and wording"]],
  ])("%s", (_, files, lists) => {
    expect(listsFor(files)).toEqual(lists);
  });

  it("一覧の名前は、docs/REVIEWING.md の見出し", () => {
    const headings = readFileSync("docs/REVIEWING.md", "utf8").split("\n");
    expect(headings).toEqual(expect.arrayContaining(listsFor([CODE]).map((list) => `## ${list}`)));
  });
});

// 作った基準と、作った表。どの選び方も、Meep の表を変えても壊れずに確かめられるように
const CRITERIA: Record<string, string> = {
  "criteria/letters.md":
    "# Letters\n\n## Vowels\n\nHow to look.\n\n- **A1**: a\n- **A2, A3**: b\n- **A4**: c\n\n## Rest\n\n- **A5**: d",
  "criteria/words.md": "# Words\n\n## Verbs\n\n- **W1**: e",
};
const readMadeUp = (path: string): string =>
  Object.entries(CRITERIA).find(([file]) => path.endsWith(file))?.[1] ?? "";

describe("groupsFor", () => {
  const VOWELS = "letters: Vowels";
  // 見出しごとの、項目の番号
  const picked = (table: GroupTable, ...files: Parameters<typeof groupsFor>[1]) =>
    Object.fromEntries(
      groupsFor(table, files, readMadeUp).map(({ viewpoint, heading, section }) => [
        `${viewpoint}: ${heading}`,
        section.items.flatMap(numbersOf),
      ]),
    );

  it("場所の合う見出しを、表の順に、呼び出したファイルと、見出しの下の文と一緒に返す", () => {
    const table: GroupTable = {
      words: { Verbs: [{ paths: ["b/*.ts"] }] },
      letters: { Rest: [{ paths: ["c/*.ts"] }], Vowels: [{ paths: ["a/*.ts", "b/*.ts"] }] },
    };
    const files = ["a/1.ts", "b/1.ts", "c/1.ts", "d/1.ts"].map((path) => changed(path, ""));
    expect(groupsFor(table, files, readMadeUp)).toEqual([
      {
        viewpoint: "words",
        heading: "Verbs",
        because: ["b/1.ts"],
        section: { intro: [], items: ["- **W1**: e"] },
      },
      {
        viewpoint: "letters",
        heading: "Rest",
        because: ["c/1.ts"],
        section: { intro: [], items: ["- **A5**: d"] },
      },
      {
        viewpoint: "letters",
        heading: "Vowels",
        because: ["a/1.ts", "b/1.ts"],
        section: {
          intro: ["How to look."],
          items: ["- **A1**: a", "- **A2, A3**: b", "- **A4**: c"],
        },
      },
    ]);
  });

  it("テストと test/ の下は、inTests の使い方だけを呼び出し、ほかのファイルは、それを呼び出さない", () => {
    const table: GroupTable = {
      letters: { Vowels: [{ paths: ["a/**"] }], Rest: [{ paths: ["a/**"], inTests: true }] },
    };
    expect(picked(table, changed("a/1.test.ts", ""))).toEqual({ "letters: Rest": ["A5"] });
    expect(picked(table, changed("a/test/1.ts", ""))).toEqual({ "letters: Rest": ["A5"] });
    expect(Object.keys(picked(table, changed("a/1.ts", "")))).toEqual([VOWELS]);
  });

  it("行も決めてあれば、変わった行のどれかに合うファイルだけが呼び出す", () => {
    const table: GroupTable = { letters: { Vowels: [{ paths: ["a/*.ts"], lines: /key/ }] } };
    const other = changed("a/1.ts", "x");
    const [found] = groupsFor(table, [other, changed("a/2.ts", "x", "onkey")], readMadeUp);
    expect(found.because).toEqual(["a/2.ts"]);
    expect(picked(table, other)).toEqual({});
  });

  it("どんな行になるか分からないファイル(まだないもの)は、行も決めてある見出しも呼び出す", () => {
    const table: GroupTable = { letters: { Vowels: [{ paths: ["a/*.ts"], lines: /key/ }] } };
    expect(Object.keys(picked(table, { path: "a/1.ts" }))).toEqual([VOWELS]);
  });

  it("番号も決めてあれば、その項目だけを、呼び出したファイルの分を合わせて、基準の順に、1度ずつ返す", () => {
    const table: GroupTable = {
      letters: {
        Vowels: [
          { paths: ["a/*.ts"], items: ["A4"] },
          { paths: ["b/*.ts"], items: ["A3", "A2"] },
          { paths: ["c/*.ts"] },
        ],
      },
    };
    const [a, b, c] = ["a/1.ts", "b/1.ts", "c/1.ts"].map((path) => changed(path, ""));
    expect(picked(table, a)).toEqual({ [VOWELS]: ["A4"] });
    expect(picked(table, a, b)).toEqual({ [VOWELS]: ["A2", "A3", "A4"] });
    expect(groupsFor(table, [a, b], readMadeUp)[0].because).toEqual(["a/1.ts", "b/1.ts"]);
    // 番号を決めていない場所も一緒に変われば、全部
    expect(picked(table, a, c)).toEqual({ [VOWELS]: ["A1", "A2", "A3", "A4"] });
  });

  it("いくつかの番号を持つ項目は、そのどれか1つが決めてあれば返す", () => {
    const table: GroupTable = { letters: { Vowels: [{ paths: ["a/*.ts"], items: ["A3"] }] } };
    expect(picked(table, changed("a/1.ts", ""))).toEqual({ [VOWELS]: ["A2", "A3"] });
  });

  it("監査だけが見る項目は、同じ見出しのほかの項目が呼び出されても、返さない", () => {
    const table: GroupTable = {
      letters: {
        Vowels: [
          { paths: ["a/*.ts"], items: ["A1"] },
          { auditOnly: "why", items: ["A2", "A4"] },
        ],
        Rest: [{ auditOnly: "why" }],
      },
    };
    expect(picked(table, changed("a/1.ts", ""))).toEqual({ [VOWELS]: ["A1"] });
  });

  it("基準に見出しがなければ、どれがないかを言って投げる", () => {
    const table: GroupTable = { letters: { Consonants: [{ paths: ["a/*.ts"] }] } };
    expect(() => picked(table, changed("a/1.ts", ""))).toThrow(
      'the criteria of letters have no items under "Consonants"',
    );
  });
});

const group = (viewpoint: string, count: number, heading = "Any"): Group => ({
  viewpoint,
  heading,
  because: ["a.ts"],
  section: { intro: [], items: Array.from({ length: count }, (_, i) => `- **A${i}**: a`) },
});
const ALL = ["Tests", "Code", "Docs and wording"] as const;

describe("partsFor", () => {
  const names = (groups: Group[], size: number, lists: Parameters<typeof partsFor>[0] = [...ALL]) =>
    partsFor(lists, groups, size).map(({ name }) => name);

  it("差分も項目も上限までなら、1人に全部を渡す", () => {
    const groups = [group("bugs", SPLIT_ITEMS_ABOVE)];
    expect(partsFor([...ALL], groups, MAX_DIFF_FOR_ONE)).toEqual([
      { name: "all", lists: ALL, groups },
    ]);
  });

  it("差分が上限を超えれば、一覧ごとと、基準の項目に分ける", () => {
    const groups = [group("bugs", 1)];
    expect(partsFor([...ALL], groups, MAX_DIFF_FOR_ONE + 1)).toEqual([
      { name: "tests", lists: ["Tests"], groups: [] },
      { name: "code", lists: ["Code"], groups: [] },
      { name: "docs", lists: ["Docs and wording"], groups: [] },
      { name: "criteria", lists: [], groups },
    ]);
  });

  it("当てる一覧と項目のないものは、分けたものに入れない", () => {
    expect(names([], MAX_DIFF_FOR_ONE + 1, ["Docs and wording"])).toEqual(["docs"]);
  });

  it("項目だけが上限を超えれば、一覧は1人のまま、項目を、観点の切れ目で、数の近い2つに分ける", () => {
    const groups = [
      group("bugs", 30, "One"),
      group("bugs", 30, "Two"),
      group("docs", 30),
      group("security", 20),
      group("sync", 10),
    ];
    expect(partsFor([...ALL], groups, 1)).toEqual([
      { name: "lists", lists: ALL, groups: [] },
      { name: "criteria-1", lists: [], groups: groups.slice(0, 2) },
      { name: "criteria-2", lists: [], groups: groups.slice(2) },
    ]);
    // いちばん近い切れ目が、最後にあるとき
    const reversed = partsFor([...ALL], groups.toReversed(), 1);
    expect(reversed.map((part) => countItems(part.groups))).toEqual([0, 60, 60]);
  });

  it("差分も項目も上限を超えれば、一覧ごとと、2つに分けた項目にする", () => {
    const groups = [group("bugs", SPLIT_ITEMS_ABOVE), group("sync", 1)];
    const parts = names(groups, MAX_DIFF_FOR_ONE + 1);
    expect(parts).toEqual(["tests", "code", "docs", "criteria-1", "criteria-2"]);
  });

  it("上限を超えた項目が1つの観点だけなら、分けない", () => {
    const groups = [group("bugs", 60, "One"), group("bugs", 60, "Two")];
    expect(names(groups, 1)).toEqual(["lists", "criteria"]);
  });
});

describe("partsCovering", () => {
  it("一覧か見出しのどれかを受け持つものだけを返す", () => {
    const groups = [group("bugs", 1), group("sync", 1, "Other")];
    const parts = partsFor([...ALL], groups, MAX_DIFF_FOR_ONE + 1);
    const covering = (...args: [Parameters<typeof partsFor>[0], Group[]]) =>
      partsCovering(parts, ...args).map(({ name }) => name);
    expect(covering(["Tests", "Code"], [])).toEqual(["tests", "code"]);
    expect(covering([], [group("sync", 1, "Other")])).toEqual(["criteria"]);
    expect(covering([], [group("bugs", 1, "Other"), group("sync", 1)])).toEqual([]);
  });

  it("いくつもの一覧を受け持つものを、そのうちの1つでも合えば返す", () => {
    const parts = partsFor([...ALL], [group("bugs", SPLIT_ITEMS_ABOVE + 1)], 1);
    const covering = partsCovering(parts, ["Docs and wording"], []);
    expect(covering.map(({ name }) => name)).toEqual(["lists"]);
  });
});
