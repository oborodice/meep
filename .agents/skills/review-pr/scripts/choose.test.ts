import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import {
  countItems,
  type Group,
  groupsFor,
  listsFor,
  openingOf,
  MAX_DIFF_FOR_ONE,
  SPLIT_ITEMS_ABOVE,
  partsCovering,
  partsFor,
  sectionsOf,
} from "./choose.ts";

const changed = (path: string, ...lines: string[]) => ({ path, lines });
const DOCUMENT = changed("docs/UI.md", "Text");
const SKILL = changed(".agents/skills/audit/SKILL.md", "Text");
const TEST = changed("worker/v1/memos.integration.test.ts", "expect(1)");
const TEST_HELPER = changed("worker/test/api.ts", "export {}");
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

describe("groupsFor", () => {
  const criteria = (viewpoint: string) =>
    readFileSync(new URL(`../../../criteria/${viewpoint}.md`, import.meta.url), "utf8");
  const groups = (...files: Parameters<typeof groupsFor>[0]) => groupsFor(files, criteria);
  const headings = (...files: Parameters<typeof groupsFor>[0]) =>
    groups(...files).map(({ viewpoint, heading }) => `${viewpoint}: ${heading}`);
  const numbers = (heading: string, ...files: Parameters<typeof groupsFor>[0]) =>
    groups(...files)
      .find((group) => group.heading === heading)
      ?.section.items.flatMap(numbersOf);

  // 同じ見出しが2つの観点にあることもあるため、「観点: 見出し」で選ぶ
  const itemsUnder = (heading: string, ...files: Parameters<typeof groupsFor>[0]) =>
    groups(...files)
      .find((group) => `${group.viewpoint}: ${group.heading}` === heading)
      ?.section.items.flatMap(numbersOf);

  it("場所の合う見出しを、呼び出したファイルと一緒に返す", () => {
    const other = changed("worker/v1/index.ts", "");
    const promised = groups(CODE, other, changed("lefthook.yml", "")).find(
      ({ heading }) => heading === "What was promised",
    );
    expect(promised?.viewpoint).toBe("architecture");
    expect(promised?.because).toEqual([CODE.path, other.path]);
  });

  it("テストと test/ の下は、コードの場所に合っても、テストの項目だけを呼び出す", () => {
    expect(headings(TEST)).toEqual(["tests: Passing for the wrong reason"]);
    expect(headings(TEST_HELPER)).toEqual([
      "architecture: Which part depends on which",
      "architecture: Where code sits",
      "tests: Passing for the wrong reason",
    ]);
    expect(itemsUnder("tests: Passing for the wrong reason", TEST_HELPER)).toEqual(["T42"]);
    // コードは、テストの項目を呼び出さない
    expect(headings(CODE).filter((heading) => heading.startsWith("tests:"))).toEqual([]);
  });

  it("エージェントが従う文書は、文書の項目を呼び出す。基準は、手順の項目を呼び出さない", () => {
    const step = "Run `node a.ts`.";
    expect(headings(changed(".agents/skills/work-issue/SKILL.md", step))).toEqual([
      "docs: Steps",
      "docs: Documents against each other",
      "docs: Where text goes",
      "docs: The work-issue and review-pr skills",
    ]);
    expect(headings(changed(".agents/criteria/docs.md", step))).toEqual([
      "docs: Documents against each other",
      "docs: Where text goes",
      "docs: The audit skills",
    ]);
  });

  it("行も決めてある見出しは、変わった行のどれかに合うときだけ返す", () => {
    const heading = "bugs: Typing through an IME";
    const component = "src/lib/nav/shell/Sidebar.svelte";
    const other = changed("src/lib/nav/Header.svelte", "<p>");
    const found = groups(other, changed(component, "<p>", "onkeydown={close}")).find(
      (group) => `${group.viewpoint}: ${group.heading}` === heading,
    );
    expect(found?.because).toEqual([component]);
    expect(headings(other)).not.toContain(heading);
  });

  it.each(["<button onclick={remove}>", "<button {onclick}>"])(
    "フォーカスの語がない部品でも、押すもの(%s)があれば、フォーカスの行き先の項目だけを返す",
    (line) => {
      const file = changed("src/lib/memos/New.svelte", line);
      expect(numbers("With the keyboard alone", file)).toEqual(["M1"]);
    },
  );

  it("スクリプトは、コマンドに渡す引数の行だけが変わっても、引数の項目を返す", () => {
    expect(numbers("Injection", changed("scripts/deploy.ts", '"--json",'))).toEqual(["1.2.5"]);
  });

  it("CONTRIBUTING.md は、コマンドの行が変わったときだけ、書いてあることをコマンドと比べる項目を返す", () => {
    const items = (line: string) =>
      numbers("What each document states", changed("docs/CONTRIBUTING.md", line));
    expect(items("$ node scripts/a.ts --b")).toEqual(["W5"]);
    expect(items("One purpose per pull request.")).toBeUndefined();
  });

  it("新しい部品も、確かめる画面を使えば、ほかの機能と重なるときの項目を呼び出す", () => {
    const file = changed("src/lib/memos/New.svelte", "<ConfirmDialog onconfirm={empty} />");
    expect(headings(file)).toContain("bugs: Features that meet");
  });

  it.each([
    ['<main class="min-h-dvh">', "usability: Other browsers"],
    ['<button class="outline-none">', "accessibility: With the keyboard alone"],
  ])("Tailwind の書き方(%s)でも、合う見出しを返す", (line, heading) => {
    expect(headings(changed("src/App.svelte", line))).toContain(heading);
  });

  it("どんな行になるか分からないファイル(まだないもの)は、行も決めてある見出しを、どれも呼び出す", () => {
    const heading = "bugs: Typing through an IME";
    expect(headings({ path: "src/lib/nav/New.svelte" })).toContain(heading);
    expect(headings(changed("src/lib/nav/New.svelte", "<p>"))).not.toContain(heading);
  });

  it.each([
    ['<button class="btn btn-error">', "usability: Nothing there, and failures"],
    ['<button class="min-h-touch">', "usability: Fingers and keyboards of phones"],
  ])("言葉が似ているだけの行(%s)では、見出しを返さない", (line, heading) => {
    expect(headings(changed("src/lib/ui/New.svelte", line))).not.toContain(heading);
  });

  it("画面が使う、指の動きの受け取り方の行は、端末のジェスチャーの項目を返す", () => {
    const line = 'element.style.touchAction = zoomed() ? "auto" : "pinch-zoom";';
    const file = changed("src/lib/images/viewer/swipe.svelte.ts", line);
    expect(headings(file)).toContain("usability: Fingers and keyboards of phones");
  });

  it.each([
    ["let signInRequired = $state(localStorage.getItem(KEY) !== SIGNED_IN);", true],
    ["let db = open();", true],
    ["const otherTabs = connectOtherTabs<Memo>(CHANNEL, apply);", true],
    ["let shown = $state(false);", false],
    ['export const memos = sqliteTable("memos", {', false],
    ["  const image = blob();", false],
  ])("読み込んだだけで動く行(%s)なら、その項目を返す: %s", (line, picked) => {
    const found = itemsUnder(
      "architecture: Which part depends on which",
      changed("src/lib/a.ts", line),
    );
    expect(found?.includes("A7") ?? false).toBe(picked);
  });

  it("後から出る文(<p>)だけを足した部品でも、伝え方と、出しておく時間の項目を返す", () => {
    const file = changed("src/lib/ui/New.svelte", "<p>{done}</p>");
    expect(itemsUnder("accessibility: What is announced", file)).toEqual(["4.1.3", "M4"]);
    expect(itemsUnder("usability: Nothing there, and failures", file)).toEqual(["U47", "U48"]);
  });

  it("番号も決めてあれば、その項目だけを、合ったファイルの分を合わせて、基準の順に返す", () => {
    const script = changed("scripts/deploy.ts", "");
    const server = changed("worker/seq.ts", "");
    const heading = "The Worker and the scripts";
    expect(numbers(heading, script)).toEqual(["C75", "C76"]);
    expect(numbers(heading, script, server)).toEqual(["C73", "C74", "C75", "C76"]);
    const both = groups(script, server).find((group) => group.heading === heading);
    expect(both?.because).toEqual([script.path, server.path]);
  });

  it("番号を決めていない場所も一緒に変われば、全部の項目を返す", () => {
    const [update, deploy] = ["update", "deploy"].map((name) => changed(`scripts/${name}.ts`, ""));
    const all = sectionsOf(criteria("operations")).get("Part 2: updates")?.items;
    expect(numbers("Part 2: updates", update, deploy)).toEqual(all?.flatMap(numbersOf));
    expect(numbers("Part 2: updates", deploy)).toEqual(["K22", "K23", "K30"]);
  });

  it.each([
    [
      "Esc で閉じる行",
      "src/lib/ui/New.svelte",
      "{closeOnEscape}",
      "bugs: Features that meet",
      "B25",
    ],
    ["キーを受け取る行", "src/lib/ui/New.svelte", "{onkeydown}", "bugs: Features that meet", "B25"],
    [
      "離れたときに動く行",
      "src/lib/ui/New.svelte",
      "<input {onfocusout} />",
      "bugs: Timing",
      "B30",
    ],
    [
      "離れたとき(blur)に動く行",
      "src/lib/ui/New.svelte",
      "<input {onblur} />",
      "bugs: Timing",
      "B30",
    ],
    ["押し終えるまで待つ行", "src/lib/ui/New.svelte", "afterPress(finish);", "bugs: Timing", "B30"],
    [
      "押すもの",
      "src/lib/ui/New.svelte",
      "<button {onclick}>",
      "accessibility: What is announced",
      "M4",
    ],
    [
      "文字を打つ場所の動き",
      "src/lib/memos/MemoForm.svelte",
      "() => {}",
      "sync: Closed halfway",
      "H1",
    ],
    [
      "書きかけの順を決める時刻",
      "src/lib/memos/MemoForm.svelte",
      "draft.updatedAt = Date.now();",
      "bugs: Values at the edges",
      "B17",
    ],
    [
      "mise の版",
      ".github/workflows/ci.yml",
      "          version: 2026.12.12",
      "architecture: Settings and configuration",
      "A50",
    ],
  ])(
    "%s が変われば、それを見る項目だけを返し、ほかの行なら返さない",
    (_, path, line, heading, item) => {
      expect(itemsUnder(heading, changed(path, line))).toEqual([item]);
      expect(itemsUnder(heading, changed(path, "<div>"))).toBeUndefined();
    },
  );

  it.each([
    [
      "ライセンスの文",
      "vite/license-texts/musl.txt",
      "operations: Part 8: license notices",
      "K122",
    ],
    ["端末から受け取る API", "worker/app/memos.ts", "sync: Not sent", "N5"],
    ["画像を並べる部品", "src/lib/memos/card/CardThumbnails.svelte", "usability: Waiting", "U43"],
    [
      "時計で数える同期の状態",
      "src/lib/sync/sync-status.svelte.ts",
      "bugs: Values at the edges",
      "B17",
    ],
    [
      "時計で決める、サインアウトの印",
      "src/lib/auth/unfinished-sign-out.ts",
      "bugs: Values at the edges",
      "B17",
    ],
    ["頼んだ時刻を覚える同期", "src/lib/sync/sync.ts", "bugs: Values at the edges", "B17"],
    [
      "打ったばかりかを時計で決める所",
      "shared/take-up-just-typed.ts",
      "bugs: Values at the edges",
      "B17",
    ],
    ["lint の設定", ".oxlintrc.json", "architecture: Which part depends on which", "A1"],
  ])("%s は、どの行が変わっても、それを見る項目だけを返す", (_, path, heading, item) => {
    expect(itemsUnder(heading, changed(path, ""))).toEqual([item]);
  });

  it("package.json は、スクリプトの行が変わったときだけ、スクリプトの項目を返す", () => {
    const items = (line: string) => numbers("The scripts", changed("package.json", line));
    expect(items('    "check": "node scripts/check.ts",')).toEqual(["B59", "B61"]);
    expect(items('    "vite": "^8.0.0",')).toBeUndefined();
  });

  it("いくつかの番号を持つ項目は、そのどれかが決めてあれば、1度だけ返す", () => {
    const found = numbers("Signing in", changed(".dev.vars.example", ""));
    expect(found).toEqual(expect.arrayContaining(["6.2.1", "6.2.4"]));
    expect(found).toHaveLength(new Set(found).size);
  });

  it("基準に見出しがなければ、どれがないかを言って投げる", () => {
    expect(() => groupsFor([changed(".github/dependabot.yml", "")], () => "")).toThrow(
      'security.md has no items under "GitHub"',
    );
  });
});

it("sectionsOf は、項目と、その前の文を、すぐ上の見出しに分ける。項目のない見出しは入れない", () => {
  const criteria =
    "# Title\n\n## Whole\n\n### Part\n\nHow.\n\n- **A1**: a\n- **A2**: b\n\n## Next\n\n- c";
  expect([...sectionsOf(criteria)]).toEqual([
    ["Part", { intro: ["How."], items: ["- **A1**: a", "- **A2**: b"] }],
    ["Next", { intro: [], items: ["- c"] }],
  ]);
});

it("openingOf は、題の後、初めの見出しまでの文を返す", () => {
  expect(openingOf("# Title\n\nWords.\n\n| a |\n\n## One\n\nHow.\n\n- a")).toEqual([
    "Words.",
    "| a |",
  ]);
});

it("sectionsOf は、同じ見出しが2つあれば、初めのほうの項目を黙って落とさずに投げる", () => {
  expect(() => sectionsOf("## Same\n\n- a\n\n## Same\n\n- b")).toThrow('two headings "Same"');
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
