// チェックリストと報告の行から、項目の番号を読む

// 参照先のもの(6.2.1)か、Meep のもの(M1、B12)
const NUMBER = String.raw`(?:\d+(?:\.\d+)+|[A-Z]\d+)`;
const LEADING_NUMBERS = new RegExp(String.raw`^- \**(${NUMBER}(?:, ${NUMBER})*)`);

// 行の初めに並ぶ番号。「- **6.1.1, 6.3.1**: …」
export const numbersOf = (line: string): string[] =>
  LEADING_NUMBERS.exec(line)?.[1].split(", ") ?? [];
