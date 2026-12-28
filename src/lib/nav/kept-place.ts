// 一覧のどこを見ていたかを、履歴の1つごとに覚え、戻る・進む・読み込み直しで、同じ所から見られるようにする。
// ブラウザの戻し方には任せない。一覧は初めの分しか並べないため(IncrementalList.svelte)、前の位置までページの長さがなく、途中で止まる。
// 位置(scrollY)ではなくカードで覚える。離れている間に、上のメモが増えても減っても、同じカードから見られるように。
// 履歴に置くのは、ID と数だけ(メモの中身は置かない。サインアウトしても残るため)

// id: 見えていた一番上のカード。index: そのときの、上からの番号(0から。離れている間に消えたら、今その番号にあるカードから見せる)。
// top: カードの上の端の、画面の上からの距離(px)
export type Place = { id: string; index: number; top: number };

history.scrollRestoration = "manual";

// 画面を出してから、利用者が何かしたか。したら、前の所へは戻さない(一覧を読み終える前に、書く欄に打ち始めた等)
let used = false;
for (const type of ["pointerdown", "keydown", "wheel"])
  addEventListener(type, () => (used = true), { capture: true, passive: true });

// 画面を移ったときに、新しい画面を並べる前に呼ぶ。前の画面でスクロールした分を、持ち越さないように頭に戻す
export function startScreen(): void {
  used = false;
  scrollTo(0, 0);
}

// 今の履歴で前に見ていた所。頭から見せるなら undefined
export function placeToRestore(): Place | undefined {
  return used ? undefined : (history.state as { place?: Place } | null)?.place;
}

// スクロールが止まってから覚えるまで(ms)。スクロールの間ずっと書き換えると、Safari が断るため(10秒に100回まで)
export const SETTLED_MS = 150;

// 一覧が出ている間、見ている所を履歴に覚える。やめる関数を返す。find: 今見ている所を測る(頭にいれば undefined)。
// 止まるのを待つ間に離れても残るよう、押した・キーを打った・画面が裏に回った・ページを離れたときは、すぐ覚える
export function keepPlace(find: () => Place | undefined): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function saveLater() {
    clearTimeout(timer);
    timer = setTimeout(save, SETTLED_MS);
  }
  function save() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    history.replaceState({ ...history.state, place: find() }, "");
  }
  const leaving = new AbortController();
  const options = { capture: true, passive: true, signal: leaving.signal };
  addEventListener("scroll", saveLater, options);
  for (const type of ["pointerdown", "visibilitychange", "pagehide"])
    addEventListener(type, save, options);
  // 押したままのキー(↓ でスクロールし続ける等)では、繰り返すたびに書くことになり、上の回数を超えるため、初めの1回だけにする
  addEventListener("keydown", (e) => !e.repeat && save(), options);
  // 並べた時点の所も覚える(戻さなかったときに、前の所を残さないように)
  saveLater();
  return () => {
    clearTimeout(timer);
    leaving.abort();
  };
}
