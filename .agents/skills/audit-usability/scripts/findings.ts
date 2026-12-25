import { firstFew, printList } from "../../audit/scripts/print-list.ts";

// 1つの行に添える、出た所の数。同じ物は多くの状態に出るため、行き先になる分だけ
const SHOWN_PLACES = 3;

// 測って出た行を、出た所と並べて溜め、題ごとに出す。同じ行は1つにまとめる
export class Findings {
  readonly #titles: Map<string, Map<string, string[]>>;

  constructor(titles: string[]) {
    this.#titles = new Map(titles.map((title) => [title, new Map()]));
  }

  // 1つの所で同じ行がいくつ出ても、所は1度だけ添える
  add(title: string, found: string[], place: string): void {
    const lines = this.#titles.get(title);
    for (const line of new Set(found)) lines?.set(line, [...(lines.get(line) ?? []), place]);
  }

  print(): void {
    for (const [title, lines] of this.#titles) {
      const printed = [...lines].map(
        ([line, places]) => `${line} (${firstFew(places, SHOWN_PLACES)})`,
      );
      printList(title, printed);
    }
  }
}
