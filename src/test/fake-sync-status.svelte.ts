// ブラウザのテストで、同期の状態(src/lib/sync/sync-status.svelte.ts)の代わりに使う。
// 本物と同じく、値を変えると画面に伝わる($state)。テストの中から変える
import { vi } from "vitest";
import type { HeldBy, LoadFailure, SyncResult, syncStatus } from "../lib/sync/sync-status.svelte";
import { resetMocks } from "./reset-mocks";

const INITIAL = {
  // 送信待ちの件数
  pending: 0,
  // 送信待ちに画像があるか
  imagesPending: false as boolean,
  // ブラウザがオンラインと見ているか
  online: true as boolean,
  // 送信待ちが、すぐには送れない理由
  heldBy: null as HeldBy | null,
  // ほかのタブ・Service Worker を、長く待っているか
  waitingLong: false as boolean,
  // 受け取りの最中か
  receiving: false as boolean,
  // 前回受け取ったときに失敗したか
  receiveFailing: false as boolean,
  // 失敗したまま、長く受け取れていないか
  receiveFailingLong: false as boolean,
  // この画面が古く、送ることも受け取ることもできないか
  outdated: false as boolean,
  // 前回、端末への保存に失敗したか
  saveFailed: false as boolean,
  // このタブで書いたものの保存に失敗したままか
  ownSaveFailed: false as boolean,
  // そのうち、書き直しを待っているものがあるか
  writesFailing: false as boolean,
  // 起動したときに、端末に保存したものを読み込めなかった理由
  loadFailure: null as LoadFailure | null,
  // 同期ボタンを押した結果
  result: null as SyncResult | null,
  // このメモが、送れるのを待っているか(始めは、どのカードにも印を付けない)
  isWaiting: (_id: string): boolean => false,
} satisfies Partial<typeof syncStatus>;

export const fakeSyncStatus = $state({
  ...INITIAL,
  setLoadFailed: vi.fn(),
} satisfies Partial<typeof syncStatus>);

// 始めの状態(送信待ちなし・送れている・印なし)に戻す。前のテストで変えた値・仕込んだ動きを残さないため
export function resetSyncStatus(): void {
  Object.assign(fakeSyncStatus, INITIAL);
  resetMocks(fakeSyncStatus);
}
