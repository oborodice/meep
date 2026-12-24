// でたらめな操作(random-operations.ts)の後に、端末・タブ・サーバが同じものを持つかを比べる

type Row = { id: string; deletedAt?: number | null };
type Memo = Row & { body: string; createdAt: number; trashedAt: number | null };
// 端末かサーバが持っているもの
export type Held = { memos: Memo[]; categories: Row[] };
// shown は、タブごとの、画面に出ている本文(上から)
export type DeviceState = { stored: Held & { outbox: unknown[] }; shown: string[][] };

// メモの本文は「印 手直し」の形で書く。印は、直しても変わらない
export const tagOf = (body: string): string => body.split(" ")[0];

const alive = <R extends Row>(rows: R[]): R[] => rows.filter(({ deletedAt }) => deletedAt == null);

// 項目の順に左右されないように、並べてから文字にする。deletedAt は、サーバの行だけが持つため、端末の行にも足してそろえる
const contents = (rows: Row[]): Map<string, string> =>
  new Map(
    alive(rows).map((row) => [
      row.id,
      JSON.stringify(
        Object.entries({ ...row, deletedAt: null }).sort(([a], [b]) => (a < b ? -1 : 1)),
      ),
    ]),
  );

// 食い違いを、1つ1行で返す。written は書いたメモの印、deleted は完全に削除したメモの印
export function disagreements(
  server: Held,
  devices: DeviceState[],
  written: ReadonlySet<string>,
  deleted: ReadonlySet<string>,
): string[] {
  const found: string[] = [];
  const onScreen = alive(server.memos)
    .filter(({ trashedAt }) => trashedAt === null)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(({ body }) => body);

  for (const [i, { stored, shown }] of devices.entries()) {
    if (stored.outbox.length > 0)
      found.push(`device ${i} hasn't sent ${JSON.stringify(stored.outbox)}`);
    for (const kind of ["memos", "categories"] as const) {
      const [there, here] = [contents(server[kind]), contents(stored[kind])];
      for (const id of new Set([...there.keys(), ...here.keys()]))
        if (there.get(id) !== here.get(id))
          found.push(`${kind} ${id}: server ${there.get(id)}, device ${i} ${here.get(id)}`);
    }
    for (const [j, bodies] of shown.entries())
      if (JSON.stringify(bodies) !== JSON.stringify(onScreen))
        found.push(
          `device ${i} tab ${j} shows ${JSON.stringify(bodies)}, server ${JSON.stringify(onScreen)}`,
        );
  }

  const tags = new Set(alive(server.memos).map(({ body }) => tagOf(body)));
  for (const tag of written) {
    if (!tags.has(tag) && !deleted.has(tag)) found.push(`${tag} is gone`);
    if (tags.has(tag) && deleted.has(tag)) found.push(`${tag} came back`);
  }
  return found;
}
