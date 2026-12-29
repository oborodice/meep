declare global {
  interface Window {
    // 押しを通す物(pointer-events: none)も、elementsFromPoint が見つけるようにしている間に、measure を動かす
    withEverythingHit: <T>(measure: () => T) => T;
    // measure に topAt を渡して動かし、その返すものを返す
    withTopAt: <T>(measure: (topAt: TopAt) => T) => T;
  }
}

// 点(x, y)で、一番上に見えている物。target とその中の物は、押しを通し、何も描いていなくても、見えている物とする
export type TopAt = (target: Element, x: number, y: number) => Element | null;

// 押しを下へ通す物(pointer-events: none)も数えて、点の一番上に見えている物を答える withTopAt と、その元になる withEverythingHit を、画面に足す。
// document.elementFromPoint は、押したときに届く物を答えるため、押しを通す物を飛ばす。
// 操作できなくした(inert)物(ブラウザが、当たる所をなくすため)と、::before・::after だけが描く面は、これでも見つからない。
// 画面の中で動く(外の値は使えない)。addIsClear(is-clear.ts)も要る
export function addTopAt(): void {
  // 面か絵を描く物か。文字だけ・線だけの物は、下が見えるため数えない(本文のリンクに重ねて引く下線等)
  const paints = (element: Element) => {
    if (!element.checkVisibility({ opacityProperty: true })) return false;
    if (element.matches("img, canvas") || element instanceof SVGGeometryElement) return true;
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return !window.isClear(backgroundColor) || backgroundImage !== "none";
  };
  window.withEverythingHit = (measure) => {
    const everythingHit = new CSSStyleSheet();
    everythingHit.replaceSync("* { pointer-events: auto !important }");
    document.adoptedStyleSheets.push(everythingHit);
    try {
      return measure();
    } finally {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (sheet) => sheet !== everythingHit,
      );
    }
  };
  window.withTopAt = (measure) => {
    // 押しが届くように変える前に、押しを通す物を覚える
    const lettingThrough = new Set(
      [...document.querySelectorAll("*")].filter(
        (element) => getComputedStyle(element).pointerEvents === "none",
      ),
    );
    return window.withEverythingHit(() =>
      measure(
        (target, x, y) =>
          document
            .elementsFromPoint(x, y)
            .find(
              (element) =>
                target.contains(element) || !lettingThrough.has(element) || paints(element),
            ) ?? null,
      ),
    );
  };
}
