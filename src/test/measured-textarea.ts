// ブラウザのテストで、画面を測る処理(text-position・collapsible 等)に渡す入力欄。
// 枠・余白・字の大きさ・行の高さを決めておき、文字の左端は、枠と余白の内側(INSET)から始まる。
// 字の大きさと行の高さは、ページの既定(16px と、その1.5倍)と違う値にする
// (測る処理が入力欄の設定を読み忘れても、ページの既定とたまたま合って、気付けないことがないように)
import { onTestFinished } from "vitest";

export const BORDER = 2;
export const PADDING = 8;
export const INSET = BORDER + PADDING;
export const LINE = 26;
// 幅。中身の幅は、枠と余白を引いた 180px で、字の大きさ 20px の「あ」が9文字入る
export const WIDTH = 200;

type Options = {
  // 見える行の数(決めなければ、ブラウザの既定)
  rows?: number;
  // はみ出した分を隠す(アプリの入力欄と同じく、スクロールバーを出さない)
  overflowHidden?: boolean;
};

// value を入れた入力欄をページに置く。テストの後に取り除く
export function measuredTextarea(value: string, options: Options = {}): HTMLTextAreaElement {
  const element = document.createElement("textarea");
  measure(element, value, options);
  document.body.append(element);
  onTestFinished(() => element.remove());
  return element;
}

// ほかで作った入力欄(部品の中に差し込んだもの等)を、同じ設定にし、value を入れる
export function measure(
  element: HTMLTextAreaElement,
  value: string,
  { rows, overflowHidden }: Options = {},
): void {
  Object.assign(element.style, {
    boxSizing: "border-box",
    width: `${WIDTH}px`,
    border: `${BORDER}px solid`,
    padding: `${PADDING}px`,
    fontSize: "20px",
    lineHeight: `${LINE}px`,
    resize: "none",
  });
  if (overflowHidden) element.style.overflow = "hidden";
  if (rows) element.rows = rows;
  element.value = value;
}
