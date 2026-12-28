// 名前は、前後の空白・改行を取り除いて保存する(見えない空白で、同じに見える名前が並ばないように)
export function normalizeCategoryName(name: string): string {
  return name.trim();
}
