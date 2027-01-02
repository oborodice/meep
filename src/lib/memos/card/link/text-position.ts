// 入力欄(textarea)の中の文字の位置を、入力欄の左上からの距離で測る。
// 入力欄には、中の文字が画面のどこにあるかを知る手段がないため、同じ幅・同じ文字の設定の見えない複製を作り、
// その中で同じ位置に置いた印の位置を測る

import { onTextStyleChange } from "../../../text-style";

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

type TextLayout = Record<(typeof COPIED_STYLES)[number], string>;

function readTextLayout(textarea: HTMLTextAreaElement): TextLayout {
  const style = getComputedStyle(textarea);
  return Object.fromEntries(COPIED_STYLES.map((name) => [name, style[name]])) as TextLayout;
}

function writeTextLayout(to: HTMLElement, layout: TextLayout): void {
  for (const name of COPIED_STYLES) to.style[name] = layout[name];
}

// 入力欄の文字の並び方を、ほかの要素(写した層)に写す
function copyTextLayout(textarea: HTMLTextAreaElement, to: HTMLElement): void {
  writeTextLayout(to, readTextLayout(textarea));
}

// 写した値は px の決まった値のため、画面の幅(スマホを横にする・サイドバーの開け閉め)や文字の設定
// (ブラウザの文字の大きさ・文字の間)が変わると古くなり、入力欄と違う所で折り返す。そのため、変われば写し直す。
// 多くのカードが同時に変わるため、見張りは全てで1つにし、全ての入力欄を読んでから書く
// (読みと書きを交互にすると、書いた後の読みのたびに並べ直しが起きるため)
const followed = new Map<HTMLTextAreaElement, HTMLElement>();
let resizes: ResizeObserver | undefined;
let stopWatchingStyle: (() => void) | undefined;

function recopy(textareas: HTMLTextAreaElement[]): void {
  const copies = textareas.map(
    (textarea) => [followed.get(textarea)!, readTextLayout(textarea)] as const,
  );
  for (const [to, layout] of copies) writeTextLayout(to, layout);
}

// 見張りに渡す関数。followTextLayout の中に書かない。中で作った関数は、使わなくても、そのときの textarea と to を
// 持ち続ける(返す関数と同じ囲みの中にあるため)。大きさの見張り(resizes)は作り直さず、文字の設定の見張りも、
// 付いていく入力欄がある間は続くため、見張りを作ったときの入力欄が、消えた後も、周りの画面ごとメモリに残る
const recopyResized = (entries: ResizeObserverEntry[]) =>
  recopy(entries.map((entry) => entry.target as HTMLTextAreaElement));
const recopyAll = () => recopy([...followed.keys()]);

// textarea の文字の並び方を to に写し、その後も写し続ける。返す関数でやめる
export function followTextLayout(textarea: HTMLTextAreaElement, to: HTMLElement): () => void {
  copyTextLayout(textarea, to);
  followed.set(textarea, to);
  resizes ??= new ResizeObserver(recopyResized);
  resizes.observe(textarea);
  // 文字の間等は、入力欄の大きさを変えないことがある(高さを決めた入力欄等)
  stopWatchingStyle ??= onTextStyleChange(recopyAll);
  return () => {
    followed.delete(textarea);
    resizes!.unobserve(textarea);
    if (followed.size === 0) {
      stopWatchingStyle?.();
      stopWatchingStyle = undefined;
    }
  };
}

type TextPosition = { top: number; left: number; height: number };
// 渡した indexes と同じ数・同じ順
type TextPositions<Indexes> = { [K in keyof Indexes]: TextPosition };

// indexes(文字と文字の間を 0 から数える)のそれぞれにある文字の、上端・左端・高さ。
// 上端と高さは、行ではなく文字の箱(字の大きさ分)のもの。行の高さが字より大きいと、行の上下に少しずつ隙間が残る。
// 複製を並べるのは、長い本文では時間がかかる。打つたびに測るため、いくつ測っても1度で済ませ、
// 一番後ろの index の行より後は写さない(改行の後の文字は、その前の並びに関わらない)
export function textPositions<Indexes extends number[]>(
  textarea: HTMLTextAreaElement,
  ...indexes: Indexes
): TextPositions<Indexes> {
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
  const { value } = textarea;
  const lineEnd = value.indexOf("\n", Math.max(...indexes));
  // 改行も写す(index が改行そのものを指すことがあるため)
  const text = lineEnd === -1 ? value : value.slice(0, lineEnd + 1);
  // 印は index の1文字だけにし、続きの文字も後ろに置く(続きがないと、折り返す位置が入力欄と変わるため)。
  // 本文の終わりには文字がないため、幅のない文字(ゼロ幅スペース)を置く。幅のある文字を置くと、行の右の端近くでは
  // その文字が行に収まらず、直前の語ごと次の行へ送られ、カーソルより1行下を測ってしまうため
  const markers = new Map<number, HTMLElement>();
  let end = 0;
  for (const index of [...new Set(indexes)].sort((a, b) => a - b)) {
    const marker = document.createElement("span");
    marker.textContent = text[index] ?? "\u200b";
    mirror.append(text.slice(end, index), marker);
    markers.set(index, marker);
    end = index + 1;
  }
  mirror.append(text.slice(end));
  document.body.append(mirror);
  const border = { top: parseFloat(style.borderTopWidth), left: parseFloat(style.borderLeftWidth) };
  const positions = indexes.map((index) => {
    const marker = markers.get(index)!;
    return {
      top: marker.offsetTop + border.top - textarea.scrollTop,
      left: marker.offsetLeft + border.left,
      height: marker.offsetHeight,
    };
  });
  mirror.remove();
  return positions as TextPositions<Indexes>;
}
