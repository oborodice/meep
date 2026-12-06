// アプリの画面と、それぞれのパス。読み込んだだけでは URL に触れない(テストの置き換えからも読み込めるように)。
// 画面は「すべてのメモ」(/)・「ゴミ箱」(/trash)・カテゴリ(/category/<ID>)
export type Route = { kind: "all" } | { kind: "trash" } | { kind: "category"; id: string };

export const ALL: Route = { kind: "all" };
export const TRASH: Route = { kind: "trash" };

export function categoryRoute(id: string): Route {
  return { kind: "category", id };
}

// すべてのメモ・ゴミ箱の名前(上の列とサイドバーに出す)。カテゴリの名前は、カテゴリの層から読む
export const NAMES = { all: "すべてのメモ", trash: "ゴミ箱" } as const;

const CATEGORY_PREFIX = "/category/";

export function pathOf(route: Route): string {
  switch (route.kind) {
    case "all":
      return "/";
    case "trash":
      return "/trash";
    case "category":
      return CATEGORY_PREFIX + encodeURIComponent(route.id);
  }
}

// パスから画面を決める。知らないパスなら null。カテゴリがあるかは、ここでは確かめない(カテゴリの画面で確かめる)
export function parse(path: string): Route | null {
  if (path === "/") return ALL;
  if (path === "/trash") return TRASH;
  if (path.startsWith(CATEGORY_PREFIX)) {
    const id = path.slice(CATEGORY_PREFIX.length);
    if (id !== "" && !id.includes("/")) return categoryRoute(decodeURIComponent(id));
  }
  return null;
}

// 同じ画面か(同じパスになるか)
export function isSame(a: Route, b: Route): boolean {
  return pathOf(a) === pathOf(b);
}
