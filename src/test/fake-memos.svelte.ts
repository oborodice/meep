// ブラウザのテストで、メモの状態(src/lib/memos/memos.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。端末の保存・送信はしない(src/lib/memos/memos.integration.test.ts で確かめている。外した画像は、src/lib/memos/undo-offer/image-removal.integration.test.ts)
import { vi } from "vitest";
import type { Memo } from "#shared/memo";
import type { memos } from "../lib/memos/memos.svelte";
import { resetMocks } from "./reset-mocks";

const initial = () =>
  ({
    // 全てのメモ・ゴミ箱に出すメモ。テストの中から変える
    list: [] as Memo[],
    trashed: [] as Memo[],
    // 取り消しを出している、ゴミ箱に入れたメモのID。テストの中から変える
    justTrashed: null as string | null,
    // その取り消しが出たら「元に戻す」を選ぶか。テストの中から変える
    undoTakesFocus: true as boolean,
    // 取り消しを出している、カードで外した画像。テストの中から変える
    removedImages: null as typeof memos.removedImages,
    // 端末の保存から読み終えたか。テストの中から変える
    loaded: true as boolean,
    // サーバのメモを一度でも受け取り終えたか。テストの中から変える
    received: true as boolean,
    // ほかの端末・タブの変更を、一覧に出した回数。テストの中から変える
    arrivals: 0,
  }) satisfies Partial<typeof memos>;

export const fakeMemos = $state({
  ...initial(),
  // 保存済みのメモを読み込む。既定では、すぐ読み込み終わる
  load: vi.fn(async () => {}),
  add: vi.fn(),
  updateBody: vi.fn(),
  startConversion: vi.fn(),
  endConversion: vi.fn(),
  blurBody: vi.fn(),
  arrivedBody: vi.fn(),
  isEmptiedHere: vi.fn(() => true),
  imageCount: vi.fn(() => 0),
  hiddenImageCount: vi.fn(() => 0),
  addImages: vi.fn<typeof memos.addImages>(async () => 0),
  moveToTrash: vi.fn(),
  restore: vi.fn(),
  undoTrash: vi.fn(),
  removeImage: vi.fn(),
  undoRemoveImages: vi.fn(),
  holdRemovedImages: vi.fn(),
  releaseRemovedImages: vi.fn(),
  trashEmptied: vi.fn(() => false),
  holdUndo: vi.fn(),
  releaseUndo: vi.fn(),
  deleteForever: vi.fn(),
  useCard: vi.fn(),
} satisfies Partial<typeof memos>);

// 始めの状態(メモなし・ゴミ箱は空・取り消しなし・読み終えた・受け取り終えた)に戻す。前のテストで変えた値・仕込んだ動きを残さないため
export function resetMemos(): void {
  Object.assign(fakeMemos, initial());
  resetMocks(fakeMemos);
}
