// 画面の色(テーマ)。「自動」(端末に合わせる。既定)・「ライト」・「ダーク」から選ぶ。
// ライト・ダークを選んだら端末に覚え(localStorage)、<html> の data-theme で daisyUI の色を切り替える。
// 「自動」では data-theme を付けず、daisyUI が端末の設定(prefers-color-scheme)に従う
export type ThemeChoice = "system" | "light" | "dark";

// index.html の、描画の前にテーマを当てるスクリプトと同じキーにする
export const THEME_KEY = "meep:theme";

export function readTheme(): ThemeChoice {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

// 画面に当てる(端末には覚えない)
export function applyTheme(choice: ThemeChoice): void {
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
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
  if (choice === "system") localStorage.removeItem(THEME_KEY);
  else localStorage.setItem(THEME_KEY, choice);
  applyTheme(choice);
}
