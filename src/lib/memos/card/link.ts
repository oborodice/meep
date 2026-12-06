// 本文の中の URL を見つける(カーソルが URL の上にあるときに「リンクを開く」を出すため)。
// 開けるのは http・https だけにする(javascript: 等を開かないように)。大文字で書いたもの(HTTPS:// 等)も見つける
// (スマホの入力で、先頭が大文字になることがあるため)。
// 空白と、日本語の括弧・句読点で区切る(「https://example.com」のように、続けて書かれることが多いため)
const URL_PATTERN = /https?:\/\/[^\s<>"「」『』（）、。]+/gi;
// URL の後ろに続けて書かれやすい記号は、URL に含めない(「https://example.com.」の . 等)。
// 閉じ括弧は、URL の中の開き括弧と対になっていれば残す(https://ja.wikipedia.org/wiki/Foo_(bar) 等)
function trimTrailing(url: string): string {
  while (/[.,!?:;)\]'’]$/.test(url)) {
    if (url.endsWith(")") && count(url, "(") >= count(url, ")")) break;
    url = url.slice(0, -1);
  }
  return url;
}

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

// position(カーソルの位置。文字と文字の間を 0 から数える)が URL の上か、URL のすぐ前後にあれば、
// その URL と、本文の中で URL が始まる位置を返す
export function urlAt(body: string, position: number): { url: string; start: number } | null {
  for (const match of body.matchAll(URL_PATTERN)) {
    const url = trimTrailing(match[0]);
    const start = match.index;
    if (position >= start && position <= start + url.length)
      return URL.canParse(url) ? { url, start } : null;
  }
  return null;
}
