// 入力欄(textarea)の中の文字の位置を、入力欄の左上からの距離で測る。
// 入力欄には、中の文字が画面のどこにあるかを知る手段がないため、同じ幅・同じ文字の設定の見えない複製を作り、
// その中で同じ位置に置いた印の位置を測る

// 文字の並び方(折り返す位置)に関わる設定だけを写す
const COPIED_STYLES = [
  "boxSizing",
  "width",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderStyle",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "fontFamily",
  "fontSize",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "fontFeatureSettings",
  "letterSpacing",
  "lineHeight",
  "textIndent",
  "textTransform",
  "wordSpacing",
  "wordBreak",
  "tabSize",
] as const;

// 入力欄の文字の並び方を、ほかの要素(写した層)に写す
export function copyTextLayout(textarea: HTMLTextAreaElement, to: HTMLElement): void {
  const style = getComputedStyle(textarea);
  for (const name of COPIED_STYLES) to.style[name] = style[name];
}

export type TextPosition = { top: number; left: number; height: number };

// index(文字と文字の間を 0 から数える)にある文字の、上端・左端・高さ。
// 上端と高さは、行ではなく文字の箱(字の大きさ分)のもの。行の高さが字より大きいと、行の上下に少しずつ隙間が残る
export function textPosition(textarea: HTMLTextAreaElement, index: number): TextPosition {
  const style = getComputedStyle(textarea);
  const mirror = document.createElement("div");
  copyTextLayout(textarea, mirror);
  // 入力欄と同じく、改行と空白をそのまま残し、長い語も幅で折り返す
  Object.assign(mirror.style, {
    position: "absolute",
    top: "0",
    left: "-9999px",
    visibility: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  });
  const value = textarea.value;
  // 印は index の1文字だけにし、続きの文字も後ろに置く(続きがないと、折り返す位置が入力欄と変わるため)。
  // 本文の終わりには文字がないため、幅のない文字(ゼロ幅スペース)を置く。幅のある文字を置くと、行の右の端近くでは
  // その文字が行に収まらず、直前の語ごと次の行へ送られ、カーソルより1行下を測ってしまうため
  const marker = document.createElement("span");
  marker.textContent = value[index] ?? "\u200b";
  mirror.append(value.slice(0, index), marker, value.slice(index + 1));
  document.body.append(mirror);
  const border = { top: parseFloat(style.borderTopWidth), left: parseFloat(style.borderLeftWidth) };
  const position = {
    top: marker.offsetTop + border.top - textarea.scrollTop,
    left: marker.offsetLeft + border.left,
    height: marker.offsetHeight,
  };
  mirror.remove();
  return position;
}
