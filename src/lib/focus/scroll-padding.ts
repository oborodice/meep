// ページの上下で、重ねて出すもの(上の列・下の知らせ)に隠れる高さを、ページの scroll-padding にする。
// ブラウザは、選んだ所を見える所まで動かすとき(Tab 等)や scrollIntoView で、この高さを避けて止める
// (付けないと、画面の端ぴったりまで動かし、上の列・知らせの裏に隠してしまう)。見た目は変わらない。
// 上の列は名前を広げると高くなり、知らせは出入りするため、測った高さを使う側が渡す。返す関数で外す。
// 下の高さは、CSS の変数 --reserved-bottom にも入れる。広い画面のサイドバーは、ページとは別にスクロールし、
// 知らせはその手前に出るため、サイドバーも同じ高さを避けて止める(AppShell.svelte)
const root = () => document.documentElement;

export function reserveTop(px: number): () => void {
  root().style.scrollPaddingTop = `${px}px`;
  return () => (root().style.scrollPaddingTop = "");
}

export function reserveBottom(px: number): () => void {
  root().style.scrollPaddingBottom = `${px}px`;
  root().style.setProperty("--reserved-bottom", `${px}px`);
  return () => {
    root().style.scrollPaddingBottom = "";
    root().style.removeProperty("--reserved-bottom");
  };
}

// 上で隠れる高さ(px)。自分で動かすときに、上の列の裏かを見るため
export function reservedTop(): number {
  return parseFloat(getComputedStyle(root()).scrollPaddingTop) || 0;
}
