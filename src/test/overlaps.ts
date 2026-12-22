// ブラウザのテストで、2つの四角が重なるか(辺が触れるだけなら重ならない)
export function overlaps(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
