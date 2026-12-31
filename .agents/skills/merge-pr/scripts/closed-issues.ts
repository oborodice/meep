// マージすると GitHub が閉じる issue を、PR の題と本文、コミットの文から拾う。
// GitHub のページで手でつないだものは、どの文にも出ないため拾えない

// 閉じる言葉と、すぐ後の issue(#12、GH-12、owner/repo#12、アドレス)。
// GitHub がどこまで拾うかの細かい決まりは公開されていないため、間の記号は広めに許す(拾いすぎても、止まって人が見るだけ)
const CLOSING =
  /(?<![a-z])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[\s:*_[]*(?:GH-|(?:https?:\/\/github\.com\/)?(?<repository>[\w.-]+\/[\w.-]+)?(?:#|\/issues\/))(?<number>\d+)/gi;

// repository(owner/repo)の issue は #12、ほかのリポジトリのものは owner/repo#12 の形で返す
export function closedIssues(texts: string[], repository: string): string[] {
  const found = texts.flatMap((text) =>
    [...text.matchAll(CLOSING)].map(({ groups }) => {
      const named = groups?.repository ?? repository;
      const isOwn = named.toLowerCase() === repository.toLowerCase();
      return `${isOwn ? "" : named}#${groups?.number}`;
    }),
  );
  return [...new Set(found)];
}
