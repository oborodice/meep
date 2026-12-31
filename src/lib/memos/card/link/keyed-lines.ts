// 本文の1行。key は、行が増減しても、同じ行なら変わらない
export type KeyedLine = { readonly key: number; readonly text: string };

let lastKey = 0;

// 変わった後の行(lines)に、変わる前の行(before)の key を引き継ぐ。画面の行の要素を使い回し、変わった行だけを書き換えるため
// (何行目かを key にすると、改行を1つ足しただけで、その下の全ての行が書き換わり、行の多い本文で遅くなる)。
// 一度に変わるのは、ふつう1か所のため、初めと終わりの同じ行を除いた残りを、変わった行とみなす。
// 変わった行も、前から順に key を引き継ぐ(文字を打っただけの行を、作り直さないように)
export function keepKeys(before: readonly KeyedLine[], lines: readonly string[]): KeyedLine[] {
  const shorter = Math.min(before.length, lines.length);
  let head = 0;
  while (head < shorter && before[head]!.text === lines[head]) head++;
  let tail = 0;
  while (tail < shorter - head && before.at(-1 - tail)!.text === lines.at(-1 - tail)) tail++;
  const changed = before.slice(head, before.length - tail);
  return [
    ...before.slice(0, head),
    ...lines
      .slice(head, lines.length - tail)
      .map((text, i) => ({ key: changed[i]?.key ?? ++lastKey, text })),
    ...before.slice(before.length - tail),
  ];
}
