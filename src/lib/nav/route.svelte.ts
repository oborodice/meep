// 今どの画面を出しているか。URL のパスで決め、戻る・進むで切り替わる(スマホの戻るで一覧に戻れるように)。
// サーバと Service Worker は、知らないパスにも index.html を返すため、どのパスで開いてもここに来る
import { ALL, isSame, routeOf, pathOf, type Route } from "./routes";
import { isBackLayerEntry } from "./back-layer";

// 知らないパスで開いたら、全てのメモを出し、URL も / に直す(履歴は増やさない)
function initial(): Route {
  const route = routeOf(location.pathname);
  if (route) return route;
  history.replaceState(null, "", pathOf(ALL));
  return ALL;
}

let current = $state<Route>(initial());

// 重ねたものの印の上で置き換えたときの、印の下の履歴の元のパスと、置き換え先。
// 印の下は戻るまで書き換えられないため、戻ってそのパスに来たときに置き換える。
// 戻った後も覚えておく(印から画面を選ぶと、印が選んだ画面になり、印の下に来るのは、さらに先へ進んでから戻ったときになるため。
// 同じパスの履歴がほかにもあることもある)。元のパスは、なくなったカテゴリの画面で、二度と使われないため、いつ来ても置き換えてよい
const underMark = new Map<string, string>();

addEventListener("popstate", () => {
  const to = underMark.get(location.pathname);
  if (to !== undefined) history.replaceState(null, "", to);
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
    // 重ねたもの(引き出したサイドバー)から選んだときは、その印を、移った画面に置き換える。
    // 印の後に積むと、閉じるときに印を戻そうとして、選んだ画面から戻ってしまう。印を残しても、「戻る」が1回空振りする
    if (isBackLayerEntry()) history.replaceState(null, "", pathOf(to));
    else history.pushState(null, "", pathOf(to));
    current = to;
  },
  // 画面を切り替え、今の履歴を置き換える(なくなったカテゴリを開いたとき等。戻るで、なくなった画面に戻らないように)
  // 重ねたもの(大きく見る画面・引き出したサイドバー)の印の上では、印のまま URL だけを替え、印の下も戻ったときに替える。
  // 印を消すと、「戻る」が重ねたものを閉じるのと一緒に1画面戻る。印の下を残すと、閉じたときに、なくなった画面を一瞬通る
  replace(to: Route): void {
    if (isBackLayerEntry()) {
      // 同じ画面に、もう一度置き換えたときは、印の下の元のパスを覚えたままにする
      if (location.pathname !== pathOf(to)) underMark.set(location.pathname, pathOf(to));
      // 前の画面で見ていた所(kept-place.ts)は、持ち越さない
      history.replaceState({ ...history.state, place: undefined }, "", pathOf(to));
    } else history.replaceState(null, "", pathOf(to));
    current = to;
  },
};
