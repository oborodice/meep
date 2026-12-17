import type { AppliedChanges } from "#shared/db";

// 同じブラウザのほかのタブに、このタブでの変更と、このタブがサーバから受け取った変更を知らせる(メモとカテゴリで、知らせの名前を分ける)。
// IndexedDB はタブ同士で共有されるが、一覧はタブごとに持つため、知らせないと揃わず、古い一覧のタブで編集すると上書きしてしまう
// (受け取った番号もタブ同士で共有するため、ほかのタブは同じ変更を自分では受け取らない)。自分が送った知らせは自分には届かない。
// apply は、ほかのタブからの知らせと、サーバから受け取った変更を、このタブの一覧に出す(ほかのタブには知らせない)
export function connectOtherTabs<T>(name: string, apply: (changes: AppliedChanges<T>) => void) {
  const channel = new BroadcastChannel(name);
  channel.addEventListener("message", (e: MessageEvent<AppliedChanges<T>>) => apply(e.data));

  // ほかのタブに知らせる。変更がなければ知らせない
  function notify(changes: AppliedChanges<T>): void {
    if (changes.saved.length === 0 && changes.deleted.length === 0) return;
    channel.postMessage(changes);
  }

  return {
    notify,
    // サーバから受け取った変更(端末には保存済み)を、このタブに出し、ほかのタブにも知らせる
    received(changes: AppliedChanges<T>): void {
      apply(changes);
      notify(changes);
    },
  };
}
