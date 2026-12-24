// 見出しに数を付けて、その下に1行ずつ出す
export function printList(title: string, lines: string[]): void {
  console.log(`${title}: ${lines.length}`);
  for (const line of lines) console.log(`  ${line}`);
}

// 初めの shown 個だけを並べ、残りは数にする(「a, b and 3 more」)
export function firstFew(items: string[], shown: number): string {
  const rest = items.length - shown;
  return items.slice(0, shown).join(", ") + (rest > 0 ? ` and ${rest} more` : "");
}
