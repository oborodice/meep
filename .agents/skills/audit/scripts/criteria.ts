// 基準(スキル criteria と、ほかのスキルが足すもの、プロジェクトの .agents/project/criteria/)の、1つの観点の決まりを、分けてあるファイルの全部から読む。
// 1つの項目が、同じ番号で、いくつかのファイルに分かれていることがある。読む人が一部だけを見ないように、ここで1つにする
import { existsSync, readdirSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import { findParts } from "../../working-rules/scripts/find-parts.ts";
import { projectRoot } from "../../working-rules/scripts/project.ts";
import { type ReadFile, readIfThere } from "../../working-rules/scripts/files.ts";
import { numbersOf } from "./item-numbers.ts";

const CRITERIA = join(import.meta.dirname, "../../criteria");
// 動かしたプロジェクトだけの決まり。スキルと一緒に配られないので、criteria/ の外にあり、ないこともある
const PROJECT = ".agents/project/criteria";

const fromCriteria = (folder: string): string => relative(CRITERIA, folder).split(sep).join("/");

// 分けてある観点の、ファイルのあるフォルダ。criteria/ からの道のりで、この順につなぐ: どのプロジェクトでも正しい決まり、
// ほかのスキルが足すもの(parts のそれぞれ)、そのプロジェクトだけのもの。
// 最後のものを一番上からたどるのは、スキルが .agents/skills/ にも .claude/skills/ にも入るため
const partFolders = (parts: string[]): string[] => [
  ".",
  ...parts.map((folder) => fromCriteria(join(folder, "criteria"))),
  `${fromCriteria(projectRoot())}/${PROJECT}`,
];

// 観点の名前の全部。つなぐフォルダのどれかにファイルを持つ。SKILL.md は観点ではない
export function allViewpoints(parts = findParts()): string[] {
  const names = partFolders(parts)
    .map((folder) => join(CRITERIA, folder))
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder))
    .filter((name) => name.endsWith(".md") && name !== "SKILL.md")
    .map((name) => name.replace(".md", ""));
  return [...new Set(names)].toSorted();
}

export interface Section {
  // 見出しと項目の間の文。項目の言葉の意味や、確かめ方が書いてある
  intro: string[];
  // 項目ごとの文。分かれている項目は、2つ目からの部分が、字下げした行で続く
  items: string[];
}

export interface Criteria {
  // 初めの見出しまでの文。項目の言葉(「every state」「the limits」等)の意味が書いてある
  opening: string[];
  // 見出しごとの中身。項目のない見出し(題と、小見出しをまとめるもの)は入らない
  sections: Map<string, Section>;
}

// 1つのファイルの中身
function parseCriteria(text: string): Criteria {
  const linesOf = (part: string) => part.split("\n").filter((line) => line !== "");
  const sections = new Map<string, Section>();
  for (const part of text.split(/^#+ /m).slice(1)) {
    const [heading, ...lines] = linesOf(part);
    const first = lines.findIndex((line) => line.startsWith("- "));
    if (first === -1) continue;
    if (sections.has(heading)) throw new Error(`two headings "${heading}" in one file`);
    // 項目の下の行は、その項目のもの。「  - (browsers): …」は、括弧の中のものがある所だけで守る部分
    const items = lines
      .slice(first)
      .join("\n")
      .split(/\n(?=- )/);
    sections.set(heading, { intro: lines.slice(0, first), items });
  }
  return { opening: linesOf(text.split(/^## /m)[0]).slice(1), sections };
}

// 分けたファイルのフォルダから始まるリンクを、criteria/ から始まるものにする
const linksFrom = (folder: string, text: string): string =>
  text.replace(
    /\]\((?!#|\w+:)([^)]+)\)/g,
    (_, target: string) => `](${posix.normalize(`${folder}/${target}`)})`,
  );

const sameNumbers = (a: string, b: string): boolean =>
  numbersOf(a).join(", ") === numbersOf(b).join(", ");

function joinSections(whole: Section, part: Section): Section {
  const items = [...whole.items];
  for (const item of part.items) {
    const at = items.findIndex((other) => sameNumbers(other, item));
    if (at === -1) items.push(item);
    else items[at] += `\n${item.replace(/^- \*\*.*?\*\*:? */, "  - ")}`;
  }
  return { intro: [...whole.intro, ...part.intro], items };
}

export function readCriteria(viewpoint: string, readFile: ReadFile, added = findParts()): Criteria {
  // 分けたファイルの道のりを渡して、一部だけを読まないように、名前だけを受け取る
  if (!/^[a-z]+$/.test(viewpoint)) throw new Error(`not the name of a viewpoint: ${viewpoint}`);
  const file = `${viewpoint}.md`;
  const parts = partFolders(added).flatMap((folder) => {
    const text = readIfThere(readFile, join(CRITERIA, folder, file));
    return text === undefined ? [] : [parseCriteria(linksFrom(folder, text))];
  });
  // そのプロジェクトだけの観点は、criteria/ のすぐ下にない
  if (parts.length === 0) throw new Error(`no criteria for this viewpoint: ${file}`);
  const [{ opening, sections }, ...others] = parts;
  for (const part of others) {
    opening.push(...part.opening);
    for (const [heading, section] of part.sections) {
      const whole = sections.get(heading);
      sections.set(heading, whole ? joinSections(whole, section) : section);
    }
  }
  return { opening, sections };
}
