// ブラウザのテストで、メモの状態(src/lib/memos/memos.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。端末の保存・送信はしない(memos の結合テストで確かめている)
import { vi } from "vitest";
import type { Memo } from "#shared/memo";

const initial = () => ({
  // すべてのメモ・ゴミ箱に出すメモ。テストの中から変える
  list: [] as Memo[],
  trashed: [] as Memo[],
  // 取り消しを出している、ゴミ箱に入れたメモのID。テストの中から変える
  justTrashed: null as string | null,
  // 端末の保存から読み終えたか。テストの中から変える
  loaded: true,
});

export const fakeMemos = $state({
  ...initial(),
  // 保存済みのメモを読み込む。既定では、すぐ読み込み終わる
  load: vi.fn(async () => {}),
  // そのカテゴリのメモ。本物と同じく、すべてのメモ(list)から取り出す
  inCategory(categoryId: string): Memo[] {
    return fakeMemos.list.filter((memo) => memo.categoryId === categoryId);
  },
  add: vi.fn(),
  update: vi.fn(),
  moveToTrash: vi.fn(),
  restore: vi.fn(),
  undoTrash: vi.fn(),
  deleteForever: vi.fn(),
});

// 始めの状態(メモなし・ゴミ箱は空・取り消しなし・読み終えた)に戻す。前のテストで変えた値を残さないため
export function resetMemos(): void {
  Object.assign(fakeMemos, initial());
}
