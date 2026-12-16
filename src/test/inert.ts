// ブラウザのテストで、要素が、操作できなくした(inert の)要素の中にあるかを見る
export function isInert(element: Element): boolean {
  return element.closest("[inert]") !== null;
}
