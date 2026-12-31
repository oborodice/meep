// マージすると GitHub が閉じる issue を、PR の題と本文、コミットの文から拾う。
// GitHub のページで手でつないだものは、どの文にも出ないため拾えない

// 閉じる言葉と、すぐ後の issue(#12、GH-12、owner/repo#12、アドレス)。
// 拾いすぎても、止まって人が見るだけなので、間の記号は広めに許す
const CLOSING =
  /(?<![a-z])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[:*_]*\s+\S*?(?:#|\bGH-|\/issues\/)(\d+)/gi;

// 番号を、小さい順に1つずつ返す
export function closedIssues(texts: string[]): number[] {
  const found = texts.flatMap((text) =>
    [...text.matchAll(CLOSING)].map(([, number]) => Number(number)),
  );
  return [...new Set(found)].toSorted((a, b) => a - b);
}
