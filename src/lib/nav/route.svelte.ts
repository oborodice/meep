// 今どの画面を出しているか。URL のパスで決め、戻る・進むで切り替わる(スマホの戻るで一覧に戻れるように)。
// サーバと Service Worker は、知らないパスにも index.html を返すため、どのパスで開いてもここに来る
import { ALL, isSame, routeOf, pathOf, type Route } from "./routes";

// 知らないパスで開いたら、全てのメモを出し、URL も / に直す(履歴は増やさない)
function initial(): Route {
  const route = routeOf(location.pathname);
  if (route) return route;
  history.replaceState(null, "", pathOf(ALL));
  return ALL;
}

let current = $state<Route>(initial());

addEventListener("popstate", () => {
  current = routeOf(location.pathname) ?? ALL;
});

export const route = {
  get current(): Route {
    return current;
  },
  // その画面のパス(リンクの href に使う)
  path(to: Route): string {
    return pathOf(to);
  },
  // 今の画面か(サイドバーの印に使う)
  is(to: Route): boolean {
    return isSame(current, to);
  },
  // 画面を切り替え、履歴に積む。今の画面と同じなら、何もしない(戻るが空振りしないように)
  go(to: Route): void {
    if (isSame(to, current)) return;
    history.pushState(null, "", pathOf(to));
    current = to;
  },
  // 画面を切り替え、今の履歴を置き換える(なくなったカテゴリを開いたとき等。戻るで、なくなった画面に戻らないように)
  replace(to: Route): void {
    history.replaceState(null, "", pathOf(to));
    current = to;
  },
};
