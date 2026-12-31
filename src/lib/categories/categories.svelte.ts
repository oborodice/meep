import { isValidCategoryName, type Category } from "#shared/category";
import {
  deleteCategory,
  getAllCategories,
  getCategoriesByIds,
  hasReceived,
  keepUnsaved,
  putCategory,
  takeUpUnsaved,
  type AppliedChanges,
} from "#shared/db";
import { SvelteSet } from "svelte/reactivity";
import { addMissing, findById, indexById, putById, removeById } from "../by-id";
import { memos } from "../memos/memos.svelte";
import { cancelRetry, writeWithRetry } from "../storage/retry-write";
import { CHANGE_CHANNELS } from "#shared/change-notice";
import { takeUpJustTyped } from "#shared/take-up-just-typed";
import { connectOtherTabs } from "../sync/other-tabs";
import { normalizeCategoryName } from "./category-name";

type Changes = AppliedChanges<Category>;

// このタブのカテゴリ(順は問わない。並べるのは list)
const all = $state<Category[]>([]);
const list = $derived(
  all.toSorted(
    (a, b) => a.position - b.position || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  ),
);
const ids = $derived(new Set(all.map((category) => category.id)));
let loaded = $state(false);
// サーバのカテゴリを一度でも受け取ったか(端末で受け取ったことがあるか、このタブで受け取ったか)。
// 新しい端末・サインインし直した後は、受け取るまで、ほかの端末で作ったカテゴリが端末にないため
let received = $state(false);
// このタブで消えたと分かったカテゴリ(自分で消した・ほかで消された)。受け取る前でも、ないと言えるように。
// 消す前に始まった受け取り・読み直しが届けても、一覧に戻さない(サーバでも消えたままで、同じ ID で戻ることはないため)。
// このタブで消せなかった間は外す(端末には残っているため)
const removed = new SvelteSet<string>();
// 端末に書き込んでいる最中・書き直しを待っているカテゴリ(ID ごとに、最後に始めた保存)。isNew は、足してから、まだ書けていないか。
// 書き終えるまでに受け取った行は、この保存より前の名前を持つため、名前を上書きさせない(applyOutsideChanges)
const writing = new Map<string, { isNew: boolean }>();

// ほかのタブとの知らせ(other-tabs.ts)。知らせないと、ほかのタブのサイドバーが古いままになる
const otherTabs = connectOtherTabs<Category>(
  CHANGE_CHANNELS.categories,
  getCategoriesByIds,
  () => hasReceived("categories"),
  (changes) => categories.applyOutsideChanges(changes),
);

function forget(id: string): void {
  removeById(all, id);
  removed.add(id);
}

function indexOf(id: string): number {
  return indexById(all, id);
}

// 一覧の今の行を端末に保存して送信待ちに積み、書き込み終えたら、ほかのタブにも知らせる。書けなかったら、書き直す
// (書き直すときも一覧の今の行を書く。その間に受け取った行を、古い行で戻さないように)。
// 受け取り終えていて、端末に行がもうなければ、ほかで消されたカテゴリとして一覧から外す(消す前に始まった読み込みで、一覧に戻っていたため)
function store(id: string, isNew = false): void {
  const entry = { isNew: isNew || writing.get(id)?.isNew === true };
  writing.set(id, entry);
  writeWithRetry(id, () => {
    const category = findById(all, id);
    if (!category) return undefined;
    // $state のプロキシのままでは IndexedDB に保存できないため、素のオブジェクトにする
    return putCategory($state.snapshot(category), entry.isNew).then((result) => {
      if (result === "failed") return false;
      if (writing.get(id) === entry) writing.delete(id);
      if (result === "gone") forget(id);
      else otherTabs.notify({ saved: [id], deleted: [] });
      return true;
    });
  });
}

export const categories = {
  // サイドバーに出す並び。並び順の番号の小さい順。同じ番号(2台がオフラインで同時に足した等)は、作った時刻の順、それも同じなら ID の順
  get list(): readonly Category[] {
    return list;
  },

  // 端末の保存から読み終えたか(サイドバーの行が並び終えるのを待つため。AppShell.svelte)
  get loaded(): boolean {
    return loaded;
  },

  // その ID のカテゴリがないと言えるか(消された・打ち間違い)。端末から読み終えるまで・サーバから受け取るまでは、
  // まだ届いていないだけかもしれないため、このタブで消えたと分かったもののほかは false
  missing(id: string): boolean {
    return loaded && !findById(all, id) && (received || removed.has(id));
  },

  // missing が、これまで false だったカテゴリで true になりうるたびに、変わる値(足した・名前を変えただけでは変わらない)。
  // missing に条件を足したら、ここにも足す
  get missingRevision(): string {
    return `${loaded} ${received} ${removed.size}`;
  },

  // 今あるカテゴリの ID(メモが今入っているカテゴリを決めるのに使う。#shared/memo の categoryOf)。一覧が変わったときだけ作り直す
  get ids(): ReadonlySet<string> {
    return ids;
  },

  // その ID のカテゴリ(ない・消えたなら undefined)
  get(id: string): Category | undefined {
    return findById(all, id);
  },

  // IndexedDB から読み込む。読み込みの前に足したカテゴリは残す
  async load(): Promise<void> {
    const takenUp = await takeUpJustTyped("categories");
    // 受け取ったことがあるかを先に読む(間にほかのタブが初めて受け取っても、足りない一覧で、カテゴリがないと言わないように)
    const [receivedBefore, stored] = await Promise.all([
      hasReceived("categories"),
      getAllCategories(),
    ]);
    addMissing(all, stored);
    if (receivedBefore) received = true;
    loaded = true;
    // 読む間に受け取ったものが先に一覧にあれば、重ねる前の名前のため、出し直す
    await otherTabs.showEverywhere(takenUp);
  },

  // 閉じたタブが保存し終えずに残した名前を、端末のカテゴリに重ね、一覧に出し、ほかのタブにも知らせる
  async takeUpUnsaved(): Promise<void> {
    await otherTabs.showEverywhere(await takeUpUnsaved("categories"));
  },

  // 足して、すぐ保存する(名前の前後の空白は取り除く)。並びの一番下に足す(並び順の番号は、今の一番大きい番号に1を足す)。
  // 名前を認めないときは、何もせず undefined を返す(画面が先に止める。ここは念のため)
  add(rawName: string): Category | undefined {
    const name = normalizeCategoryName(rawName);
    if (!isValidCategoryName(name)) return undefined;
    const now = Date.now();
    const category: Category = {
      id: crypto.randomUUID(),
      name,
      position: Math.max(-1, ...all.map(({ position }) => position)) + 1,
      createdAt: now,
      updatedAt: now,
    };
    all.push(category);
    store(category.id, true);
    return category;
  },

  // 名前を変えて、すぐ保存する(名前の前後の空白は取り除く)。名前を認めないとき・今と同じ名前のときは何もしない
  // (変えていないのに、保存して送らないように)。返すのは、変えたか
  rename(id: string, rawName: string): boolean {
    const name = normalizeCategoryName(rawName);
    const category = findById(all, id);
    if (!category || !isValidCategoryName(name) || category.name === name) return false;
    const updatedAt = Date.now();
    putById(all, { ...category, name, updatedAt });
    keepUnsaved({ store: "categories", id, text: name, updatedAt });
    store(id);
    return true;
  },

  // 中のメモをゴミ箱に入れてから、カテゴリを消す(画面で確かめてから呼ぶ)
  remove(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    memos.trashMemosIn(id, categories.ids);
    forget(id);
    writing.delete(id);
    writeWithRetry(id, () => {
      removed.add(id);
      return otherTabs
        .notifyIfWritten(deleteCategory(id), { saved: [], deleted: [id] })
        .then((written) => {
          if (!written) removed.delete(id);
          return written;
        });
    });
  },

  // サーバから受け取った変更(端末には保存済み)を出し、ほかのタブにも知らせる(変更がなければ知らせない)。
  // 受け取ったことがあるとするのは、ほかのタブが受け取ったカテゴリも出し終えてから(あるカテゴリを、ないと言わないように)
  applyReceived(changes: Changes): void {
    otherTabs.received(changes);
    otherTabs.afterShowing(() => (received = true));
  },

  // ほかのタブからの知らせ(端末から読み直した行)と、サーバから受け取った変更(applyReceived から)を出す。ほかのタブには知らせない。IndexedDB へは受け取った処理か変更したタブが保存するため、ここでは保存しない
  // 名前を端末に書き込み終えていない(書いている最中・書き直しを待っている)カテゴリは、手元の名前を残す
  // (手元の名前が後から送られて勝つ。書き直しは、受け取った行に手元の名前を重ねた行を書く)。
  // 書けずに書き直しを待っている削除は、やめる(画面は受け取った行に変わり、消し直すと、それを消すことになるため)
  applyOutsideChanges({ saved, deleted }: Changes): void {
    for (const id of deleted) {
      writing.delete(id);
      cancelRetry(id);
      forget(id);
    }
    for (const category of saved) {
      if (removed.has(category.id)) continue;
      const local = writing.has(category.id) ? findById(all, category.id) : undefined;
      if (local) {
        putById(all, { ...category, name: local.name, updatedAt: local.updatedAt });
      } else {
        cancelRetry(category.id);
        putById(all, category);
      }
    }
  },
};
