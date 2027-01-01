// 変更に当てる一覧と、基準(.agents/criteria/)の項目を決め、項目が多ければ、いくつかに分ける。
// どの見出しが変更に関わるかは、読む人が見出しごとに答える。答えていない見出しを、黙って飛ばさせない
import type { ReadFile } from "../../audit/scripts/code/code-files.ts";
import { allViewpoints, readCriteria, type Section } from "../../audit/scripts/criteria.ts";

// レビューの一覧の名前
type List = "Tests" | "Code" | "Docs and wording";

const isDocument = (path: string): boolean => path.endsWith(".md");

// テストだけの変更でも、文書がテストの部品の名前を挙げていることがある
export const listsFor = (paths: string[]): List[] =>
  paths.every(isDocument) ? ["Docs and wording"] : ["Tests", "Code", "Docs and wording"];

export interface Group {
  viewpoint: string;
  heading: string;
  section: Section;
}

export const countItems = (groups: Group[]): number =>
  groups.reduce((sum, { section }) => sum + section.items.length, 0);

// 1つの観点の全部。監査が読む
export const groupsOf = (viewpoint: string, readFile: ReadFile): Group[] =>
  [...readCriteria(viewpoint, readFile).sections].map(([heading, section]) => ({
    viewpoint,
    heading,
    section,
  }));

// 監査だけが見る項目の、番号の後の印。わけも書いてある: 「- **C1**: [audit: the list Code] …」
const AUDIT_ONLY = /^[^:]*: \[audit: /;

// 変更を書く人と、レビューする人が読むもの
export const groupsForChanges = (readFile: ReadFile): Group[] =>
  allViewpoints()
    .flatMap((viewpoint) => groupsOf(viewpoint, readFile))
    .map(({ section: { intro, items }, ...group }) => ({
      ...group,
      section: { intro, items: items.filter((item) => !AUDIT_ONLY.test(item)) },
    }))
    .filter((group) => countItems([group]) > 0);

export const titleOf = ({ viewpoint, heading }: Group): string => `${viewpoint}, ${heading}`;

// answers は、1行に1つの答え。「<見出し>: yes」か「<見出し>: no, <わけ>」
export function chosenBy(answers: string, groups: Group[]): Group[] {
  const lines = answers
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const starts = groups.map((group) => `${titleOf(group)}: `);
  const answersTo = (start: string): string[] =>
    lines.filter((line) => line.startsWith(start)).map((line) => line.slice(start.length));
  const isAnswered = (start: string): boolean => {
    const [answer, ...more] = answersTo(start);
    return more.length === 0 && /^(?:yes\b|no, \S)/.test(answer ?? "");
  };
  const wrong = [
    ...starts
      .filter((start) => !isAnswered(start))
      .map((start) => `not answered once with "yes" or "no, <reason>": ${start.slice(0, -2)}`),
    ...lines
      .filter((line) => !starts.some((start) => line.startsWith(start)))
      .map((line) => `not the answer to a heading: ${line}`),
  ];
  if (wrong.length > 0) throw new Error(wrong.join("\n"));
  return groups.filter((_, i) => answersTo(starts[i])[0].startsWith("yes"));
}

// 1度に読む項目は、およそこれまで。植えた誤りを探す試し(2026-12)では、110〜160 を読んだ人が、328 を1人で読んだ人の
// 見落とした問題も見つけた。見出しの途中では分けないため、少し超えることがある。
// 変えるときは、書く人への同じ目安(work-issue の SKILL.md の手順4)も変える
export const ITEMS_AT_A_TIME = 150;

export interface Part {
  name: string;
  lists: List[];
  groups: Group[];
}

// 並びの近い見出しが同じ組に入り、項目の数がそろうように分ける
function divided(groups: Group[]): Group[][] {
  const total = countItems(groups);
  const share = total / Math.ceil(total / ITEMS_AT_A_TIME);
  let before = 0;
  const parts = Map.groupBy(groups, (group) => {
    const middle = before + countItems([group]) / 2;
    before += countItems([group]);
    return Math.floor(middle / share);
  });
  return [...parts.values()];
}

// 1つなら、一度に全部を見る
export function partsFor(lists: List[], groups: Group[]): Part[] {
  const parts = divided(groups);
  if (parts.length <= 1) return [{ name: "all", lists, groups }];
  return [
    { name: "lists", lists, groups: [] },
    ...parts.map((part, i) => ({ name: `criteria-${i + 1}`, lists: [], groups: part })),
  ];
}
