// 画面の色(テーマ)。「端末に合わせる」(既定)・「ライト」・「ダーク」から選ぶ。
// ライト・ダークを選んだら端末に覚え(localStorage)、<html> の data-theme で daisyUI の色を切り替える。
// 「端末に合わせる」では data-theme を付けず、daisyUI が端末の設定(prefers-color-scheme)に従う
export type ThemeChoice = "system" | "light" | "dark";

// index.html の、描画の前にテーマを当てるスクリプトと同じキーにする
export const THEME_KEY = "jeep:theme";

export function readTheme(): ThemeChoice {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

// 画面に当てる(端末には覚えない)。ほかのタブで選ばれたときにも使う
export function applyTheme(choice: ThemeChoice): void {
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
}

// 選んだテーマを端末に覚え、画面に当てる
export function saveTheme(choice: ThemeChoice): void {
  if (choice === "system") localStorage.removeItem(THEME_KEY);
  else localStorage.setItem(THEME_KEY, choice);
  applyTheme(choice);
}
