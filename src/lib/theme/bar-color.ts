import { THEME_BACKGROUNDS } from "./backgrounds";
import type { ThemeChoice } from "./theme";

// theme-color のうち、端末の設定(media)によらないもの。ライト・ダークを選んだ間だけ置く
const CHOSEN = 'meta[name="theme-color"]:not([media])';

// 端末の上下のバー(スマホのステータスバー等)を、画面に当てたテーマの背景の色にする。
// 「自動」では、index.html の2つの theme-color(端末の設定で選ぶ)に任せる。
// ライト・ダークでは、その前に端末の設定によらないものを置く(ブラウザは、条件に合う初めのものを使う)
export function applyBarColor(choice: ThemeChoice): void {
  let meta = document.head.querySelector<HTMLMetaElement>(CHOSEN);
  if (choice === "system") {
    meta?.remove();
    return;
  }
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.prepend(meta);
  }
  meta.content = THEME_BACKGROUNDS[choice];
}
