import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { isTest, readSource } from "../../audit/scripts/code/code-files.ts";
import { readCriteria } from "../../audit/scripts/criteria.ts";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import { GROUPS, type Trigger, type Use } from "./groups.ts";
import { isCommentLine } from "./change.ts";
import { groupsFor } from "./choose.ts";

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

// その1行だけが変わったときに、見出しの下から読む番号
const itemsFor = (path: string, line: string, viewpoint: string, heading: string) =>
  groupsFor([{ path, lines: [line] }], readSource)
    .find((group) => group.viewpoint === viewpoint && group.heading === heading)
    ?.section.items.flatMap(numbersOf);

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

it.each([
  ["accessibility", "What is announced", ["4.1.3", "M4"]],
  ["usability", "Nothing there, and failures", ["U47", "U48"]],
])(
  "後から出る文を足せば、%s の「%s」から %j だけを読む。変わらない文と、ほかの要素の値では、読まない",
  (viewpoint, heading, items) => {
    const read = (line: string) => itemsFor("src/lib/ui/New.svelte", line, viewpoint, heading);
    for (const line of ["<p>", "<span>{found}件</span>", '<div class="mt-2">残り{count}</div>']) {
      expect(read(line), line).toEqual(items);
    }
    for (const line of [
      "<span>件</span>",
      "<div {id}>",
      "<div>{@render item()}</div>",
      "<li>{name}</li>",
    ]) {
      expect(read(line), line).toBeUndefined();
    }
  },
);

it("時間で消すだけの行からも、知らせの項目のうち、見えるかと消えるかのものだけを読む", () => {
  for (const line of ["setTimeout(close, 4000);", "const shown = new ShownFor(4000);"]) {
    const items = itemsFor(
      "src/lib/ui/New.svelte",
      line,
      "usability",
      "Nothing there, and failures",
    );
    expect(items, line).toEqual(["U47", "U48"]);
  }
});

describe("新しい部品に足した、文字を打つ欄", () => {
  const read = (viewpoint: string, heading: string, line: string) =>
    itemsFor("src/lib/ui/New.svelte", line, viewpoint, heading);

  it.each([
    ["accessibility", "What a screen reader is given", "4.1.2"],
    ["accessibility", "Forms and mistakes", "3.3.1"],
    ["bugs", "Writing and editing", "B1"],
  ])("%s の「%s」から %s を読む。欄がなければ、読まない", (viewpoint, heading, item) => {
    for (const line of ["<input", "<textarea"]) {
      expect(read(viewpoint, heading, line), line).toContain(item);
    }
    expect(read(viewpoint, heading, "<strong>")).toBeUndefined();
  });

  it.each([
    ["sync", "Closed halfway", "H1"],
    ["sync", "What the person is told, and the end", "E4"],
    ["usability", "Fingers and keyboards of phones", "U65"],
  ])("%s の「%s」からは %s だけを読む。欄がなければ、読まない", (viewpoint, heading, item) => {
    for (const line of ["<input", "<textarea"]) {
      expect(read(viewpoint, heading, line), line).toEqual([item]);
    }
    expect(read(viewpoint, heading, "<strong>")).toBeUndefined();
  });

  it("欄のないフォームからは、フォームの項目だけを読み、打った文字の項目は読まない", () => {
    expect(read("accessibility", "Forms and mistakes", "<form>")).toContain("3.3.1");
    expect(read("bugs", "Writing and editing", "<form>")).toBeUndefined();
  });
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
