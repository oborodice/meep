// 要素が画面に近づいたら(画面の端から margin の所まで来たら)、callback を呼ぶ。見張るのをやめる関数を返す({@attach} の片付けに使う)。
// 見張りは、始めたときにも今の状態を知らせるため、始めた時点で近ければ、すぐに呼ぶ。離れてまた近づいたときも呼ぶ。
// 見る範囲は、このページの画面(root: document)。指定しないと一番外側の画面になり、iframe の中(ブラウザのテスト等)では、
// iframe の外へ広げた分が iframe の端で切られ、先に動く働きが効かない(アプリでは、どちらも同じ画面)
export function observeNear(element: Element, margin: string, callback: () => void): () => void {
  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) callback();
    },
    { root: document, rootMargin: margin },
  );
  observer.observe(element);
  return () => observer.disconnect();
}
