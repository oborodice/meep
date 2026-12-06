// 「1行目」「2行目」…と、count 行の本文を作る(長い本文を折りたたむテストで使う)
export function lines(count: number): string {
  return Array.from({ length: count }, (_, i) => `${i + 1}行目`).join("\n");
}
