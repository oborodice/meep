import { MAX_CATEGORY_NAME_LENGTH, type Category } from "#shared/category";
import { deleteCategory, getAllCategories, putCategory, type AppliedChanges } from "#shared/db";
import { isBlank } from "#shared/memo";
import { memos } from "../memos/memos.svelte";

type Changes = AppliedChanges<Category>;

// このタブのカテゴリ(順は問わない。並べるのは list)
const all = $state<Category[]>([]);
// サイドバーの並び。並び順の番号の小さい順。同じ番号(2台がオフラインで同時に足した等)は、作った時刻の順、それも同じなら ID の順
const list = $derived(
  all.toSorted(
    (a, b) => a.position - b.position || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  ),
);
// 端末の保存から読み終えたか
let loaded = $state(false);

// 同じブラウザのほかのタブに、このタブでの変更と、このタブがサーバーから受け取った変更を知らせる。一覧はタブごとに持つため、
// 知らせないと、ほかのタブのサイドバーが古いままになる(受け取った番号はタブ同士で共有するため、ほかのタブは同じ変更を
// 自分では受け取らない)。自分が送った知らせは自分には届かない
const otherTabs = new BroadcastChannel("meep-categories");
otherTabs.addEventListener("message", (e: MessageEvent<Changes>) => categories.applyRemote(e.data));

function notifyOtherTabs(changes: Changes): void {
  otherTabs.postMessage(changes);
}

function indexOf(id: string): number {
  return all.findIndex((category) => category.id === id);
}

// 名前は、前後の空白・改行を取り除いて保存する(見えない空白で、同じに見える名前が並ばないように)
function normalize(name: string): string {
  return name.trim();
}

// 名前として認めるか(サーバーと同じ決まり。空・空白と改行だけ・長すぎる名前は認めない)。取り除いた後の名前で確かめる
function isValidName(name: string): boolean {
  return !isBlank(name) && name.length <= MAX_CATEGORY_NAME_LENGTH;
}

// 端末に保存して送信待ちに積み、ほかのタブにも知らせる
function store(category: Category): void {
  putCategory(category);
  notifyOtherTabs({ saved: [category], deleted: [] });
}

export const categories = {
  // サイドバーに出す並び
  get list(): readonly Category[] {
    return list;
  },

  // 端末の保存から読み終えたか
  get loaded(): boolean {
    return loaded;
  },

  // 今あるカテゴリの ID(メモが今入っているカテゴリを決めるのに使う。#shared/memo の categoryOf)
  get ids(): ReadonlySet<string> {
    return new Set(all.map((category) => category.id));
  },

  // その ID のカテゴリ(ない・消えたなら undefined)
  get(id: string): Category | undefined {
    return all.find((category) => category.id === id);
  },

  // IndexedDB から読み込む。読み込みの前に足したカテゴリは残す
  async load(): Promise<void> {
    const stored = await getAllCategories();
    const known = new Set(all.map((category) => category.id));
    all.push(...stored.filter((category) => !known.has(category.id)));
    loaded = true;
  },

  // 足して、すぐ保存する(名前の前後の空白は取り除く)。並びの一番下に足す(並び順の番号は、今の一番大きい番号に1を足す)。
  // 名前を認めないときは、何もせず undefined を返す(画面が先に止める。ここは念のため)
  add(rawName: string): Category | undefined {
    const name = normalize(rawName);
    if (!isValidName(name)) return undefined;
    const now = Date.now();
    const category: Category = {
      id: crypto.randomUUID(),
      name,
      position: Math.max(-1, ...all.map(({ position }) => position)) + 1,
      createdAt: now,
      updatedAt: now,
    };
    all.push(category);
    store(category);
    return category;
  },

  // 名前を変えて、すぐ保存する(名前の前後の空白は取り除く)。名前を認めないとき・今と同じ名前のときは何もしない
  // (変えていないのに、保存して送らないように)
  rename(id: string, rawName: string): void {
    const name = normalize(rawName);
    const i = indexOf(id);
    if (i === -1 || !isValidName(name) || all[i].name === name) return;
    all[i] = { ...all[i], name, updatedAt: Date.now() };
    // $state のプロキシのままでは IndexedDB に保存できないため、素のオブジェクトにする
    store($state.snapshot(all[i]));
  },

  // 中のメモをゴミ箱に入れてから、カテゴリを消す(画面で確かめてから呼ぶ)
  remove(id: string): void {
    const i = indexOf(id);
    if (i === -1) return;
    memos.moveCategoryToTrash(id, categories.ids);
    all.splice(i, 1);
    deleteCategory(id);
    notifyOtherTabs({ saved: [], deleted: [id] });
  },

  // サーバーから受け取った変更(端末には保存済み)を出し、ほかのタブにも知らせる(変更がなければ知らせない)
  applyReceived(changes: Changes): void {
    categories.applyRemote(changes);
    if (changes.saved.length > 0 || changes.deleted.length > 0) notifyOtherTabs(changes);
  },

  // ほかのタブからの知らせと、サーバーから受け取った変更(applyReceived から)を出す。ほかのタブには知らせない。IndexedDB へは受け取った処理か変更したタブが保存するため、ここでは保存しない
  applyRemote({ saved, deleted }: Changes): void {
    for (const id of deleted) {
      const i = indexOf(id);
      if (i !== -1) all.splice(i, 1);
    }
    for (const category of saved) {
      const i = indexOf(category.id);
      if (i === -1) all.push(category);
      else all[i] = category;
    }
  },
};
