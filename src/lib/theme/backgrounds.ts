// テーマごとの画面の背景の色(daisyUI の base-100)。端末の上下のバー(theme-color)を、画面と同じ色にするために使う
// (index.html と manifest は vite.config.ts、ライト・ダークを選んだときは bar-color.ts)。
// theme-color は CSS の変数を読めないため、色をじかに書く
export const THEME_BACKGROUNDS = { light: "#ffffff", dark: "#1d232a" } as const;
