// 読み上げにだけ出す要素が、画面では見えないか。箱を 1px 以下に縮め、はみ出した中身を隠している
export function isVisuallyHidden(element: Element): boolean {
  const { width, height } = element.getBoundingClientRect();
  return width <= 1 && height <= 1 && getComputedStyle(element).overflow === "hidden";
}
