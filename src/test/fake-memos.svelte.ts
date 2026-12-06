// ブラウザのテストで、メモの状態(src/lib/memos/memos.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。端末の保存・送信はしない(memos の結合テストで確かめている)
import { vi } from "vitest";
import type { Memo } from "#shared/memo";

export const fakeMemos = $state({
  // 取り消せるメモ。テストの中から変える
  removed: null as Memo | null,
  undoRemove: vi.fn(),
});
