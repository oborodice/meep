// ロック(Web Locks)を、ほかのタブへの印に使うための道具。どのタブが持っているものも一覧で読め、閉じた・落ちたタブの分は外れる

// 共有で持つ。返す関数で外す
export function holdShared(name: string): () => void {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks.request(name, { mode: "shared" }, () => released);
  return release;
}

// 名前が prefix の後ろに ID を付けたものであるロックの、ID(全てのタブの分)
export async function heldIds(prefix: string): Promise<Set<string>> {
  const { held = [] } = await navigator.locks.query();
  return new Set(
    held.flatMap(({ name }) => (name?.startsWith(prefix) ? [name.slice(prefix.length)] : [])),
  );
}
