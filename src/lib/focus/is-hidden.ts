// 要素が隠れているか(display・visibility)。checkVisibility のない古い Safari(17.4 より前)では、見えているとみなす。
// checkVisibilityCSS は visibilityProperty の古い名前(新しい名前は、Chrome 120 が知らず、隠れても見えているとみなすため)
export function isHidden(element: Element): boolean {
  return !!element.checkVisibility && !element.checkVisibility({ checkVisibilityCSS: true });
}
