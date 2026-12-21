// 画面の色(テーマ)。「自動」(端末に合わせる。既定)・「ライト」・「ダーク」から選ぶ。
// ライト・ダークを選んだら端末に覚え(localStorage)、<html> の data-theme で daisyUI の色を切り替える。
// 「自動」では data-theme を付けず、daisyUI が端末の設定(prefers-color-scheme)に従う
import { applyBarColor } from "./bar-color";

export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "meep:theme";

export function readTheme(): ThemeChoice {
  let stored: string | null;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    // 端末の保存場所を読めなければ(ブラウザの設定で禁じている等)、端末に合わせた色にする
    return "system";
  }
  return stored === "light" || stored === "dark" ? stored : "system";
}

// 画面と、端末の上下のバーに当てる(端末には覚えない)
export function applyTheme(choice: ThemeChoice): void {
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  applyBarColor(choice);
}

// ほかのタブで選び直されたら、このタブにも当てる(storage の知らせは、変えたタブ以外にだけ届く。
// 保存場所が全部消されたときは、知らせのキーは null)。
// 画面のいつも出ている所(App)で受ける。テーマの選択欄はサインイン画面にはなく、そこで受けると、
// サインイン画面のタブはついていかず、サインインした後に選択欄と画面の色が食い違うため
export function followThemeElsewhere(e: Pick<StorageEvent, "key">): void {
  if (e.key === THEME_KEY || e.key === null) applyTheme(readTheme());
}

// 選んだテーマを端末に覚え、画面に当てる
export function saveTheme(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // 覚えられなくても(保存場所を禁じている等)、この画面には当てる
  }
  applyTheme(choice);
}
