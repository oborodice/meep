import { vi } from "vitest";

// 標準出力に出した行。console.log を見張ってから使う
export const printedLines = (): string[] =>
  vi
    .mocked(console.log)
    .mock.calls.join("\n")
    .split("\n")
    .map((line) => line.trim());

// 見出し「title: 数」の下に出した、数の分の行
export function printedUnder(title: string): string[] {
  const lines = printedLines();
  const start = lines.findIndex((line) => line.startsWith(`${title}: `)) + 1;
  if (start === 0) throw new Error(`"${title}" was not printed`);
  return lines.slice(start, start + Number(lines[start - 1].split(": ").at(-1)));
}
