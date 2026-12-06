// 端末の結合テストで、カテゴリを用意するための補助(送信待ち・待ち方はメモと共通。./memos)
import type { RemoteCategory } from "../api";
import type { Category } from "../category";
import { deleteCategory, getOutbox, putCategory, removeOutboxEntry } from "../db";
import { queued } from "./memos";

// 端末のカテゴリ。名前を省くと ID と同じにする。並び順は 0、作った・変えた時刻は 1
export function category(
  id: string,
  name = id,
  fields: Partial<Omit<Category, "id" | "name">> = {},
): Category {
  return { id, name, position: 0, createdAt: 1, updatedAt: 1, ...fields };
}

// サーバーから受け取るカテゴリ
export function remoteCategory(id: string, name = id): RemoteCategory {
  return { ...category(id, name), deletedAt: null };
}

// サーバーから受け取る、カテゴリの削除の知らせ
export function deletedCategory(id: string): RemoteCategory {
  return { ...category(id), deletedAt: 5 };
}

export async function saveCategory(c: Category): Promise<void> {
  const done = queued();
  putCategory(c);
  await done;
}

// 保存して、送り終えた状態にする(送信待ちのない、手元のカテゴリ)
export async function saveCategorySent(c: Category): Promise<void> {
  await saveCategory(c);
  const [sent] = await getOutbox();
  await removeOutboxEntry(sent);
}

export async function removeCategory(id: string): Promise<void> {
  const done = queued();
  deleteCategory(id);
  await done;
}
