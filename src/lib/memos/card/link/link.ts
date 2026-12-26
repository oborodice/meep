// 空白と、日本語の括弧・句読点で区切る(「https://example.com」のように、続けて書かれることが多いため)。
// 括弧は、パスの題名(「【推しの子】」等)の中でも区切る(URL のすぐ後ろの括弧書きと、見分けられないため)
const BREAKS = String.raw`\s<>"「」『』【】《》〈〉〔〕（）［］｛｝＜＞“”、。`;
// 全角の記号は、パスの中では区切らない(「レオナルド・ダ・ヴィンチ」のように、ページの題名にあるため)。
// ホスト(初めの / ? # まで)の中と、URL の終わりでだけ区切る
const FULL_WIDTH_SIGNS = "！？：；，．…・";
// 本文の中の URL を見つける(カーソルが URL の上にあるときに「リンクを開く」を出すため)。
// 開けるのは http・https だけにする(javascript: 等を開かないように)。大文字で書いたもの(HTTPS:// 等)も見つける
// (スマホの入力で、先頭が大文字になることがあるため)
const URL_PATTERN = new RegExp(
  `https?://[^${BREAKS}${FULL_WIDTH_SIGNS}/?#]+(?:[/?#][^${BREAKS}]*)?`,
  "gi",
);
const TRAILING_SIGN = new RegExp(String.raw`[.,!?:;)\]'’${FULL_WIDTH_SIGNS}]$`);

// URL の後ろに続けて書かれやすい記号は、URL に含めない(「https://example.com.」の . 等)。
// 閉じ括弧は、URL の中の開き括弧と対になっていれば残す(https://ja.wikipedia.org/wiki/Foo_(bar) 等)
function trimTrailing(url: string): string {
  while (TRAILING_SIGN.test(url)) {
    if (url.endsWith(")") && count(url, "(") >= count(url, ")")) break;
    url = url.slice(0, -1);
  }
  return url;
}

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

// 本文の中の、開ける URL と、本文の中で URL が始まる位置(前から順に)
function links(body: string): { url: string; start: number }[] {
  return [...body.matchAll(URL_PATTERN)]
    .map((match) => ({ url: trimTrailing(match[0]), start: match.index }))
    .filter(({ url }) => URL.canParse(url));
}

// position(カーソルの位置。文字と文字の間を 0 から数える)が URL の上か、URL のすぐ前後にあれば、
// その URL と、本文の中で URL が始まる位置を返す
export function urlAt(body: string, position: number): { url: string; start: number } | null {
  return (
    links(body).find(({ url, start }) => position >= start && position <= start + url.length) ??
    null
  );
}

// 本文を、URL とそれ以外に分ける(前から順に。つなげると本文に戻る)。URL に下線を引くため
export function splitByLinks(body: string): { text: string; link: boolean }[] {
  const parts: { text: string; link: boolean }[] = [];
  let end = 0;
  for (const { url, start } of links(body)) {
    if (start > end) parts.push({ text: body.slice(end, start), link: false });
    parts.push({ text: url, link: true });
    end = start + url.length;
  }
  if (end < body.length) parts.push({ text: body.slice(end), link: false });
  return parts;
}
