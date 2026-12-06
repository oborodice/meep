// 今どの画面を出しているか。URL のパスで決め、戻る・進むで切り替わる(スマホの戻るで一覧に戻れるように)。
// サーバーと Service Worker は、知らないパスにも index.html を返すため、どのパスで開いてもここに来る
import { PATHS, parse, type Route } from "./routes";

// 知らないパスで開いたら、すべてのメモを出し、URL も / に直す(履歴は増やさない)
function initial(): Route {
  const route = parse(location.pathname);
  if (route) return route;
  history.replaceState(null, "", PATHS.all);
  return "all";
}

let current = $state<Route>(initial());

addEventListener("popstate", () => {
  current = parse(location.pathname) ?? "all";
});

export const route = {
  get current(): Route {
    return current;
  },
  // その画面のパス(リンクの href に使う)
  path(to: Route): string {
    return PATHS[to];
  },
  // 画面を切り替え、履歴に積む。今の画面と同じなら、何もしない(戻るが空振りしないように)
  go(to: Route): void {
    if (to === current) return;
    history.pushState(null, "", PATHS[to]);
    current = to;
  },
};
