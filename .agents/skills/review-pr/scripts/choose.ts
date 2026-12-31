// 変わったファイルから、当てる一覧(docs/REVIEWING.md)と基準(.agents/criteria/)の項目を選び、何人のエージェントに分けるかを決める。
// エージェントに選ばせると、読み飛ばしたり、まとめたりできてしまうため、ここで決める。
// どの項目がどのファイルに合うかの表は、受け取る: 選び方は、どのプロジェクトの表でも同じ
import { matchesGlob } from "node:path";
import { isTest, type ReadFile } from "../../audit/scripts/code/code-files.ts";
import { readCriteria, type Section } from "../../audit/scripts/criteria.ts";
import { numbersOf } from "../../audit/scripts/item-numbers.ts";
import type { ChangedFile } from "./change.ts";

export interface Trigger {
  // 変わったファイル。テストと test/ の下は、inTests のときだけ当たる
  paths: string[];
  // テストと test/ の下だけに当たる
  inTests?: boolean;
  // あれば、変わった行(コメントの行は除く)のどれかに合うときだけ
  lines?: RegExp;
  // あれば、見出しの下の、この番号の項目だけ。なければ全部
  items?: string[];
}

// 変更を書くときも、レビューでも読まない項目
interface AuditOnly {
  // 変更からは分からないわけか、書く人もレビューする人も従う、同じことを求める一覧や決まり
  auditOnly: string;
  // Trigger と同じ
  items?: string[];
}

export type Use = Trigger | AuditOnly;

// 観点の名前ごとの、見出しごとの使い方
export type GroupTable = Record<string, Record<string, Use[]>>;

// docs/REVIEWING.md の見出し
type List = "Tests" | "Code" | "Docs and wording";

const isDocument = (path: string): boolean => path.endsWith(".md");

export function listsFor(files: ChangedFile[]): List[] {
  const onlyDocuments = files.every(({ path }) => isDocument(path));
  // テストだけの変更でも、文書がテストの部品の名前を挙げていることがある
  return onlyDocuments ? ["Docs and wording"] : ["Tests", "Code", "Docs and wording"];
}

const fires = ({ paths, lines, inTests = false }: Trigger, file: ChangedFile): boolean =>
  isTest(file.path) === inTests &&
  paths.some((glob) => matchesGlob(file.path, glob)) &&
  (!lines || !file.lines || file.lines.some((line) => lines.test(line)));

export interface Group {
  viewpoint: string;
  heading: string;
  // この見出しを呼び出したファイル
  because: string[];
  section: Section;
}

export function groupsFor(table: GroupTable, files: ChangedFile[], readFile: ReadFile): Group[] {
  return Object.entries(table).flatMap(([viewpoint, headings]) =>
    Object.entries(headings).flatMap(([heading, uses]) => {
      const triggers = uses.filter((use) => "paths" in use);
      const fired = triggers.filter((trigger) => files.some((file) => fires(trigger, file)));
      if (fired.length === 0) return [];
      const section = readCriteria(viewpoint, readFile).sections.get(heading);
      if (!section)
        throw new Error(`the criteria of ${viewpoint} have no items under "${heading}"`);
      const wanted = new Set(
        fired.flatMap(({ items }) => items ?? section.items.flatMap(numbersOf)),
      );
      return {
        viewpoint,
        heading,
        because: files
          .filter((file) => fired.some((trigger) => fires(trigger, file)))
          .map(({ path }) => path),
        section: {
          intro: section.intro,
          items: section.items.filter((line) =>
            numbersOf(line).some((number) => wanted.has(number)),
          ),
        },
      };
    }),
  );
}

// 1人が全部の一覧を当てるのは、一覧ごとに差分を読み直せる大きさ(文字数)まで。およそ1,000行で、
// 新しいほうから201のマージ済みの PR(2026-12)のうち、170 がこれより小さい。146,000 の PR では、
// 1人のエージェントは読み直さず、一度に読んで済ませた
export const MAX_DIFF_FOR_ONE = 40_000;
// 項目がこれより多ければ、2人に分ける。分けた後も、これを超えることがある
// (201の PR のうち10で、174まで)
export const SPLIT_ITEMS_ABOVE = 100;

export interface Part {
  name: string;
  lists: List[];
  groups: Group[];
}

export const countItems = (groups: Group[]): number =>
  groups.reduce((sum, { section }) => sum + section.items.length, 0);

// 観点の途中では分けずに、項目の数がいちばん近い2つにする
function halves(groups: Group[]): Group[][] {
  const starts = groups.flatMap(({ viewpoint }, i) =>
    i > 0 && viewpoint !== groups[i - 1].viewpoint ? [i] : [],
  );
  const larger = (start: number): number =>
    Math.max(countItems(groups.slice(0, start)), countItems(groups.slice(start)));
  const [start] = starts.toSorted((a, b) => larger(a) - larger(b));
  return start === undefined ? [groups] : [groups.slice(0, start), groups.slice(start)];
}

// 1つなら、1人のエージェントが全部を見る
export function partsFor(lists: List[], groups: Group[], size: number): Part[] {
  const small = size <= MAX_DIFF_FOR_ONE;
  const few = countItems(groups) <= SPLIT_ITEMS_ABOVE;
  if (small && few) return [{ name: "all", lists, groups }];

  const names = { Tests: "tests", Code: "code", "Docs and wording": "docs" };
  const forLists = small
    ? [{ name: "lists", lists, groups: [] }]
    : lists.map((list) => ({ name: names[list], lists: [list], groups: [] }));
  const forItems = (few ? [groups] : halves(groups)).filter((part) => part.length > 0);
  return [
    ...forLists,
    ...forItems.map((part, i) => ({
      name: forItems.length === 1 ? "criteria" : `criteria-${i + 1}`,
      lists: [],
      groups: part,
    })),
  ];
}

// parts のうち、lists か groups の見出しのどれかを受け持つもの
export const partsCovering = (parts: Part[], lists: List[], groups: Group[]): Part[] =>
  parts.filter(
    (part) =>
      part.lists.some((list) => lists.includes(list)) ||
      part.groups.some(({ viewpoint, heading }) =>
        groups.some((group) => group.viewpoint === viewpoint && group.heading === heading),
      ),
  );
