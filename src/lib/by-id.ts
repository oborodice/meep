// ID を持つものの一覧を、ID で書き換える(メモとカテゴリの一覧で使う。並びは呼ぶ側が決める)

type WithId = { readonly id: string };

// その ID の場所(なければ -1)
export function indexById(list: readonly WithId[], id: string): number {
  return list.findIndex((item) => item.id === id);
}

// その ID のもの(なければ undefined)
export function findById<T extends WithId>(list: readonly T[], id: string): T | undefined {
  return list.find((item) => item.id === id);
}

export function putById<T extends WithId>(list: T[], item: T): void {
  const i = indexById(list, item.id);
  if (i === -1) list.push(item);
  else list[i] = item;
}

export function removeById(list: WithId[], id: string): void {
  const i = indexById(list, id);
  if (i !== -1) list.splice(i, 1);
}

// まだない ID のものだけを、終わりに足す(もうあるものは、手元のほうを残す)
export function addMissing<T extends WithId>(list: T[], items: readonly T[]): void {
  const known = new Set(list.map(({ id }) => id));
  list.push(...items.filter(({ id }) => !known.has(id)));
}
