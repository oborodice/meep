// ブラウザのテストで、同期の状態(src/lib/sync/sync-status.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。テストの中から変える
import { vi } from "vitest";
import type { SyncResult } from "../lib/sync/sync-status.svelte";
import { resetMocks } from "./reset-mocks";

const INITIAL = {
  // 送信待ちの件数
  pending: 0,
  // 送信待ちに画像があるか
  imagesPending: false,
  // ブラウザがオンラインと見ているか
  online: true,
  // 前回送ったときに失敗したか
  failing: false,
  // ほかのタブ・Service Worker を、長く待っているか
  waitingLong: false,
  // 受け取りの最中か
  receiving: false,
  // 前回受け取ったときに失敗したか
  receiveFailing: false,
  // 送信待ちが1日より長く残っているか
  stale: false,
  // この画面が古く、送ることも受け取ることもできないか
  outdated: false,
  // 前回、端末への保存に失敗したか
  saveFailed: false,
  // このタブで書いたものの保存に失敗したままか
  ownSaveFailed: false,
  // そのうち、書き直しを待っているものがあるか
  writesFailing: false,
  // 起動したときに、端末に保存したものを読み込めなかったか
  loadFailed: false,
  // 同期ボタンを押した結果
  result: null as SyncResult | null,
  // このメモが、送れるのを待っているか(始めは、どのカードにも印を付けない)
  isWaiting: (_id: string): boolean => false,
};

export const fakeSyncStatus = $state({ ...INITIAL, setLoadFailed: vi.fn() });

// 始めの状態(送信待ちなし・オンライン・送れている・印なし)に戻す。前のテストで変えた値・仕込んだ動きを残さないため
export function resetSyncStatus(): void {
  Object.assign(fakeSyncStatus, INITIAL);
  resetMocks(fakeSyncStatus);
}
