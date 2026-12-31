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
const TRAILING_SIGNS = new Set(`.,!?:;)]'’${FULL_WIDTH_SIGNS}`);

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

// URL の後ろに続けて書かれやすい記号は、URL に含めない(「https://example.com.」の . 等)。
// 閉じ括弧は、URL の中の開き括弧と対になっていれば残す(https://ja.wikipedia.org/wiki/Foo_(bar) 等)。
// 1文字外すたびに URL の全体を見ない(入力のたびに動き、記号が長く続くと、その数の2乗の時間がかかって固まるため)
function trimTrailing(url: string): string {
  let unpaired = count(url, ")") - count(url, "(");
  let end = url.length;
  while (TRAILING_SIGNS.has(url.charAt(end - 1))) {
    if (url.charAt(end - 1) === ")") {
      if (unpaired <= 0) break;
      unpaired--;
    }
    end--;
  }
  return url.slice(0, end);
}

// ホストの前に、名前かパスワード(@ まで)があるか。空の名前(https://@host)は new URL() の結果に残らないため、
// 初めの @ の前に1文字足して読む(パス等の中の @ なら、足しても名前にならない)
function hasUserInfo(url: string): boolean {
  const { username, password } = new URL(url.replace("@", "x@"));
  return username !== "" || password !== "";
}

// 本文の中の、開ける URL と、本文の中で URL が始まる位置(前から順に)。
// 名前やパスワードのある URL は、別のサイトに見せかけられるため(https://accounts.google.com@evil.example 等)、リンクにしない
function links(body: string): { url: string; start: number }[] {
  return [...body.matchAll(URL_PATTERN)]
    .map((match) => ({ url: trimTrailing(match[0]), start: match.index }))
    .filter(({ url }) => URL.canParse(url) && !hasUserInfo(url));
}

// position(カーソルの位置。文字と文字の間を 0 から数える)が URL の上か、URL のすぐ前後にあれば、
// その URL と、本文の中で URL が始まる位置を返す
export function urlAt(body: string, position: number): { url: string; start: number } | null {
  return (
    links(body).find(({ url, start }) => position >= start && position <= start + url.length) ??
    null
  );
}

// 文字を、URL とそれ以外に分ける(前から順に。つなげると元に戻る)。URL に下線を引くため
export function splitByLinks(text: string): { text: string; link: boolean }[] {
  const parts: { text: string; link: boolean }[] = [];
  let end = 0;
  for (const { url, start } of links(text)) {
    if (start > end) parts.push({ text: text.slice(end, start), link: false });
    parts.push({ text: url, link: true });
    end = start + url.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), link: false });
  return parts;
}

// 本文の初めから、最後の URL のある行までを、行ごとに分ける(URL がなければ空)。下線を引くには、その後の行は要らないため
export function linesToLastLink(body: string): string[] {
  const last = links(body).at(-1);
  if (!last) return [];
  const end = body.indexOf("\n", last.start);
  return body.slice(0, end === -1 ? undefined : end).split("\n");
}
