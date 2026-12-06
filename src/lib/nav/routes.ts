// アプリの画面と、それぞれのパス・名前。読み込んだだけでは URL に触れない(テストの置き換えからも読み込めるように)。
// 画面は「すべてのメモ」(/)と「ゴミ箱」(/trash)。カテゴリ(/category/<ID>)は後で足す
export type Route = "all" | "trash";

export const PATHS: Record<Route, string> = { all: "/", trash: "/trash" };

// 上の列とサイドバーに出す名前
export const NAMES: Record<Route, string> = { all: "すべてのメモ", trash: "ゴミ箱" };

// パスから画面を決める。知らないパスなら null
export function parse(path: string): Route | null {
  for (const [route, routePath] of Object.entries(PATHS)) {
    if (path === routePath) return route as Route;
  }
  return null;
}
