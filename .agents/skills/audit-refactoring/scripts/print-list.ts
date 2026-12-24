// 見出しに数を付けて、その下に1行ずつ出す
export function printList(title: string, lines: string[]): void {
  console.log(`${title}: ${lines.length}`);
  for (const line of lines) console.log(`  ${line}`);
}
