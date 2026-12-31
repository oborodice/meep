import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { isTest, readSource } from "../../audit/scripts/code/code-files.ts";
import { readCriteria } from "../../audit/scripts/criteria.ts";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import { type ChangedFile, isCommentLine } from "./change.ts";
import { groupsFor, type Trigger, type Use } from "./choose.ts";
import { GROUPS } from "./groups.ts";

const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trimEnd().split("\n");

// 「{a,b}.ts」を、「a.ts」と「b.ts」に分ける
function alternatives(glob: string): string[] {
  const [whole, inside] = /\{([^{}]*)\}/.exec(glob) ?? [];
  if (whole === undefined || inside === undefined) return [glob];
  return inside.split(",").flatMap((part) => alternatives(glob.replace(whole, part)));
}

it("基準のファイルが、全部載っている", () => {
  const criteria = files.filter((file) => /^\.agents\/criteria\/[^/]+\.md$/.test(file));
  expect(Object.keys(GROUPS).map((viewpoint) => `.agents/criteria/${viewpoint}.md`)).toEqual(
    criteria,
  );
});

// 新しいフォルダのテストが、どの項目も呼び出さないまま、黙って残らないように
it("テストと test/ の下は、どれも、テストの項目を呼び出す", () => {
  const paths = Object.values(GROUPS.tests)
    .flat()
    .filter((use) => "paths" in use && use.inTests && !use.lines)
    .flatMap((use) => ("paths" in use ? use.paths : []));
  const left = files.filter(
    (file) => isTest(file) && !paths.some((glob) => matchesGlob(file, glob)),
  );
  expect(left).toEqual([]);
});

const changed = (path: string, ...lines: string[]): ChangedFile => ({ path, lines });
// 同じ見出しが2つの観点にあることもあるため、「観点: 見出し」で選ぶ
const itemsUnder = (heading: string, ...changes: ChangedFile[]) =>
  groupsFor(GROUPS, changes, readSource)
    .find((group) => `${group.viewpoint}: ${group.heading}` === heading)
    ?.section.items.flatMap(numbersOf);
// その1行だけが変わったときに、見出しの下から読む番号
const itemsFor = (path: string, line: string, viewpoint: string, heading: string) =>
  itemsUnder(`${viewpoint}: ${heading}`, changed(path, line));

// 忘れたことは、変わった行のどの語にも出ない
describe("書き忘れたことの項目", () => {
  const read = (viewpoint: string, heading: string, line: string) =>
    itemsFor("src/lib/ui/New.svelte", line, viewpoint, heading);

  it.each([
    ["accessibility", "Mouse and touch", ["2.5.8"]],
    ["usability", "Sizes and places", ["U15"]],
    ["usability", "Looks and states", ["U30", "U31", "U32", "U36"]],
  ])(
    "指で押す大きさも、押せるときの見た目も書いていないものを足せば、%s の「%s」から %j だけを読む。押すものがなければ、読まない",
    (viewpoint, heading, items) => {
      const pressed = [
        '<button type="submit">',
        '<IconButton size="sm" popovertarget={id} />',
        "<a {href}>",
        "<select>",
        '<label class="btn">',
        "<div aria-disabled={busy}>",
        "<li {onclick}>",
      ];
      for (const line of pressed) expect(read(viewpoint, heading, line), line).toEqual(items);
      expect(read(viewpoint, heading, "<form {onsubmit}>")).toBeUndefined();
    },
  );

  it.each([
    ["accessibility", "What is announced", ["M4", "M5"]],
    ["usability", "Waiting", ["U40"]],
  ])(
    "押したか送ったときの処理だけを足せば、%s の「%s」から %j だけを読む。処理がなければ、読まない",
    (viewpoint, heading, items) => {
      const handled = ["<button onclick={add}>", "<IconButton {onclick} />", "<form {onsubmit}>"];
      for (const line of handled) expect(read(viewpoint, heading, line), line).toEqual(items);
      expect(read(viewpoint, heading, '<button class="btn btn-sm">')).toBeUndefined();
    },
  );
});

it.each([
  ["accessibility", "Colors and contrast", "1.4.3"],
  ["usability", "Looks and states", "U35"],
])("テーマにない色のクラスを足せば、%s の「%s」から %s を読む", (viewpoint, heading, item) => {
  for (const name of ["text-gray-500", "bg-red-50", "hover:border-sky-300/50"]) {
    const line = `<div class="${name}">`;
    expect(itemsFor("src/lib/ui/New.svelte", line, viewpoint, heading), name).toContain(item);
  }
});

it("テーマの base の色は、枠線に使うときだけ、色の決まりの項目を読む。枠線用の色と、色でないクラスでは、読まない", () => {
  const read = (name: string) =>
    itemsFor("src/lib/ui/New.svelte", `<div class="${name}">`, "usability", "Looks and states");
  for (const name of ["border-base-300", "border-b-base-300"]) {
    expect(read(name), name).toContain("U35");
  }
  for (const name of ["bg-base-100", "text-base-content", "border-line", "scroll-mb-12"]) {
    expect(read(name) ?? [], name).not.toContain("U35");
  }
});

it("フォーカスを移すだけの行からは、スマホの項目のうち、文字の欄のものだけを読む。移さなければ、読まない", () => {
  const read = (path: string, line: string) =>
    itemsFor(path, line, "usability", "Fingers and keyboards of phones");
  for (const path of ["src/lib/ui/New.svelte", "src/lib/new.ts"]) {
    for (const line of [
      "input?.focus();",
      "focusFirst(input);",
      "tryFocus(input);",
      "refocusRow(id);",
    ]) {
      expect(read(path, line), `${path}: ${line}`).toEqual(["U64"]);
    }
    for (const line of ["const focused = document.activeElement;", "document.hasFocus()"]) {
      expect(read(path, line), `${path}: ${line}`).toBeUndefined();
    }
  }
});

it.each([
  ["accessibility", "Forms and mistakes"],
  ["bugs", "Writing and editing"],
])("縮めて書いた処理({onsubmit})だけの行も、%s の「%s」を読む", (viewpoint, heading) => {
  const read = (line: string) =>
    itemsFor("src/lib/memos/MemoForm.svelte", line, viewpoint, heading);
  const long = read("onsubmit={submit}");
  expect(long).toBeDefined();
  expect(read("{onsubmit}")).toEqual(long);
  expect(read("{id}")).toBeUndefined();
});

it.each(["{TRASH_DAYS}日", "const days = Math.floor(passed / DAY_MS);"])(
  "日数を数えるか見せる行(%s)があれば、画面のコードでも API でも、日時と期限と0の項目だけを読む。日数の行がなければ、読まない",
  (line) => {
    const read = (path: string, text: string) =>
      itemsFor(path, text, "bugs", "Values at the edges");
    for (const path of ["src/lib/ui/New.svelte", "src/lib/new.ts", "worker/v1/new.ts"]) {
      expect(read(path, line), path).toEqual(["B16", "B17", "B18", "B19"]);
      expect(read(path, "const wait = SECOND_MS;"), path).toBeUndefined();
    }
  },
);

const TEST = changed("worker/v1/memos.integration.test.ts", "expect(1)");
const TEST_HELPER = changed("worker/test/api.ts", "export {}");
const CODE = changed("worker/v1/memos.ts", "return 1");

describe("変わったファイルから選ぶ見出しと項目", () => {
  const headings = (...changes: ChangedFile[]) =>
    groupsFor(GROUPS, changes, readSource).map(
      ({ viewpoint, heading }) => `${viewpoint}: ${heading}`,
    );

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
    for (const path of [".agents/criteria/docs.md", ".agents/criteria/stack/docs.md"]) {
      expect(headings(changed(path, step)), path).toEqual([
        "docs: Documents against each other",
        "docs: Where text goes",
        "docs: The audit skills",
      ]);
    }
  });

  it.each(["<button onclick={remove}>", "<button {onclick}>", "<form {onsubmit}>", "{#if open}"])(
    "フォーカスの語がない部品でも、押すものや送るもの、出たり消えたりするもの(%s)があれば、フォーカスの行き先の項目だけを返す",
    (line) => {
      const file = changed("src/lib/memos/New.svelte", line);
      expect(itemsUnder("accessibility: With the keyboard alone", file)).toEqual(["M1"]);
    },
  );

  it.each([
    ["scripts/deploy.ts", "operations: Part 2: updates", ["K22", "K23", "K30"]],
    ["scripts/deploy.ts", "refactoring: The Worker and the scripts", ["C76", "C75"]],
    ["worker/seq.ts", "refactoring: The Worker and the scripts", ["C73", "C74"]],
    [
      ".dev.vars.example",
      "security: Signing in",
      ["6.2.1", "6.2.4", "6.2.12", "6.3.2", "13.2.3", "6.2.5", "6.2.8", "6.2.9"],
    ],
  ])("%s は、どの行が変わっても、%s から %j だけを返す", (path, heading, items) => {
    expect(itemsUnder(heading, changed(path, ""))).toEqual(items);
  });

  it("公開している API は、どのファイルのどの行が変わっても、約束したことの項目を返す。設定は返さない", () => {
    const promised = "architecture: What was promised";
    expect(headings(CODE)).toContain(promised);
    expect(headings(changed("worker/v1/index.ts", ""))).toContain(promised);
    expect(headings(changed("lefthook.yml", ""))).not.toContain(promised);
  });

  it("更新のスクリプトは、更新の項目を全部返す", () => {
    const all = readCriteria("operations", readSource).sections.get("Part 2: updates")?.items;
    expect(all).toBeDefined();
    expect(itemsUnder("operations: Part 2: updates", changed("scripts/update.ts", ""))).toEqual(
      all?.flatMap(numbersOf),
    );
  });

  it("部品は、キーを受け取る行が変わったときだけ、IME の項目を返す", () => {
    const read = (line: string) => headings(changed("src/lib/nav/New.svelte", line));
    expect(read("onkeydown={close}")).toContain("bugs: Typing through an IME");
    expect(read("<p>")).not.toContain("bugs: Typing through an IME");
  });

  it("スクリプトは、コマンドに渡す引数の行だけが変わっても、引数の項目を返す", () => {
    expect(itemsUnder("security: Injection", changed("scripts/deploy.ts", '"--json",'))).toEqual([
      "1.2.5",
    ]);
  });

  it("CONTRIBUTING.md は、コマンドの行が変わったときだけ、書いてあることをコマンドと比べる項目を返す", () => {
    const items = (line: string) =>
      itemsUnder("docs: What each document states", changed("docs/CONTRIBUTING.md", line));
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
    const items = (line: string) => itemsUnder("bugs: The scripts", changed("package.json", line));
    expect(items('    "check": "node scripts/check.ts",')).toEqual(["B59", "B61"]);
    expect(items('    "vite": "^8.0.0",')).toBeUndefined();
  });
});

describe.each(Object.entries(GROUPS))("基準の %s", (viewpoint, headings) => {
  const { sections } = readCriteria(viewpoint, readSource);
  const triggers = Object.values(headings)
    .flat()
    .filter((use) => "paths" in use);
  const matches = (file: string, { paths, inTests = false }: Pick<Trigger, "paths" | "inTests">) =>
    isTest(file) === inTests && paths.some((glob) => matchesGlob(file, glob));

  // 分けてある観点では、見出しの順が、つないだものと違ってもよい
  it("項目のある見出しが、全部載っている", () => {
    expect(Object.keys(headings).toSorted()).toEqual([...sections.keys()].toSorted());
  });

  it("どの項目も、変更で読むか、読まない理由があるかの、どちらか一方だけ。挙げている番号は、どれもその見出しの下にある", () => {
    const wrong = Object.entries(headings).flatMap(([heading, uses]) => {
      // 1つの行が番号をいくつか持つ項目は、そのどれかを挙げれば、行ごと入る
      const lines = (sections.get(heading)?.items ?? []).map(numbersOf);
      const countIn = (some: Use[], line: string[]) =>
        some.filter(({ items }) => !items || line.some((number) => items.includes(number))).length;
      const read = uses.filter((use) => "paths" in use);
      const left = uses.filter((use) => "auditOnly" in use);
      const inOne = (line: string[]) => {
        const reasons = countIn(left, line);
        return countIn(read, line) > 0 ? reasons === 0 : reasons === 1;
      };
      const named = uses.flatMap(({ items = [] }) => items);
      return [
        ...lines.filter((line) => !inOne(line)).map((line) => line.join(", ")),
        ...named.filter((number) => !lines.flat().includes(number)),
      ].map((item) => `${heading}: ${item}`);
    });
    expect(wrong).toEqual([]);
  });

  it("挙げている場所には、どれも、当たるファイルがある", () => {
    const nowhere = triggers.flatMap(({ paths, inTests }) =>
      paths
        .flatMap(alternatives)
        .filter((glob) => !files.some((file) => matches(file, { paths: [glob], inTests }))),
    );
    expect(nowhere).toEqual([]);
  });

  // ファイルを下のフォルダに分けても、項目が黙って外れないように
  it("フォルダのコードを挙げる場所は、どれも、下のフォルダまで届く", () => {
    const globs = triggers.flatMap(({ paths }) => paths.flatMap(alternatives));
    expect(globs.filter((glob) => /(?<!\*\*)\/\*(?:\.svelte)?(?:\.ts)?$/.test(glob))).toEqual([]);
  });

  it("挙げている行の形には、どれも、その場所のファイルに、コメントのほかに合う行がある", () => {
    const nowhere = triggers.filter(
      (trigger) =>
        trigger.lines &&
        !files
          .filter((file) => matches(file, trigger))
          .some((file) =>
            readFileSync(file, "utf8")
              .split("\n")
              .some((line) => !isCommentLine(file, line) && trigger.lines?.test(line)),
          ),
    );
    expect(nowhere).toEqual([]);
  });
});
