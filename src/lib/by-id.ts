// ID を持つものの一覧を、ID で書き換える(メモとカテゴリの一覧で使う。並びは呼ぶ側が決める)

type WithId = { readonly id: string };

// 同じ ID があれば置き換え、なければ終わりに足す
export function putById<T extends WithId>(list: T[], item: T): void {
  const i = list.findIndex(({ id }) => id === item.id);
  if (i === -1) list.push(item);
  else list[i] = item;
}

// その ID を除く(なければ何もしない)
export function removeById(list: WithId[], id: string): void {
  const i = list.findIndex((item) => item.id === id);
  if (i !== -1) list.splice(i, 1);
}
