// 測ったものを、読み比べやすい表にする

// 1行目を見出しにし、列をそろえる。数の列(2列目から)は右に寄せる
export function table(rows: string[][]): string {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => row[i]!.length)));
  return rows
    .map((row) =>
      row
        .map((cell, i) => (i === 0 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!)))
        .join("  "),
    )
    .join("\n");
}

// メモが少ないときと多いときの数。同じなら1つだけ出し、メモの数で増えるものが目に付くようにする
export const fewToMany = (few: number | string, many: number | string): string =>
  few === many ? `${few}` : `${few} -> ${many}`;

export function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

// 何回か測った時間(ms)の、真ん中の値と、一番短い・長いもの
export const spread = (times: number[]): string => {
  const [middle, least, most] = [median(times), Math.min(...times), Math.max(...times)];
  return `${Math.round(middle)} (${Math.round(least)}-${Math.round(most)})`;
};
