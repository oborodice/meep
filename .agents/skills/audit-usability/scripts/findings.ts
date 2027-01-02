import { printList } from "../../audit/scripts/print-list.ts";

// 1つの行が出た所: 状態ごとの、画面の幅
type Places = Map<string, number[]>;

// 測って出た行を、出た所と並べて溜め、題ごとに出す。同じ行は1つにまとめる
export class Findings {
  readonly #titles: Map<string, Map<string, Places>>;

  constructor(titles: string[]) {
    this.#titles = new Map(titles.map((title) => [title, new Map()]));
  }

  // 1つの所で同じ行がいくつ出ても、所は1度だけ添える
  add(title: string, found: string[], state: string, width: number): void {
    // 題は、どれも初めに渡されている
    const lines = this.#titles.get(title)!;
    for (const line of new Set(found)) {
      const places: Places = lines.get(line) ?? new Map();
      places.set(state, [...(places.get(state) ?? []), width]);
      lines.set(line, places);
    }
  }

  // 所は、残らず出す: 状態と幅の全部を、見て回ることになるため
  print(): void {
    for (const [title, lines] of this.#titles) {
      const printed = [...lines].map(([line, places]) => {
        const all = [...places].map(([state, widths]) => `${state} ${widths.join("/")}`);
        return `${line} (${all.join(", ")})`;
      });
      printList(title, printed);
    }
  }
}
