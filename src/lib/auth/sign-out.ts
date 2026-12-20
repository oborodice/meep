import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { deleteDatabase, getOutbox } from "#shared/db";
import { memos } from "../memos/memos.svelte";
import { markOutdated, pauseSync, resumeSync, syncNow } from "../sync/sync";
import { syncStatus } from "../sync/sync-status.svelte";
import { session } from "./session.svelte";

// サインアウトの結果。ok のときは、画面を読み込み直している。
// unsent は、送れていないものが残っている(消してよいかを確かめる。count はメモ・カテゴリの数で、画像だけなら 0)。
// outdated はこの画面が古い(409)、failed はそれ以外(通信の失敗・端末のデータを消せなかった等)。unsent・outdated・failed では、
// 読み込み直さない
export type SignOutResult =
  | { kind: "ok" }
  | { kind: "unsent"; count: number }
  | { kind: "outdated" }
  | { kind: "failed" };

// サーバにこの端末を消してもらう。できなければ、その結果を返す
async function tellServer(): Promise<
  Extract<SignOutResult, { kind: "outdated" | "failed" }> | undefined
> {
  try {
    const response = await api.signOut();
    if (response.status === OUTDATED_STATUS) {
      markOutdated();
      return { kind: "outdated" };
    }
    if (!response.ok) throw new Error(`Failed to log out (${response.status})`);
    return undefined;
  } catch (error) {
    console.error(error);
    return { kind: "failed" };
  }
}

// 送信待ちを送り、送れないものが残れば、その数を返す(残らなければ undefined)
async function sendAndCountUnsent(): Promise<
  Extract<SignOutResult, { kind: "unsent" }> | undefined
> {
  // ほかのタブで保存を待っている編集も、積ませてから数える(積む前に消して、黙って失わないように)
  // 書けなかった書き込み(メモ・カテゴリ)は、送信待ちにもないため、送れていないものとして足して数える
  const failedWrites = await memos.saveAllTabs();
  await syncNow();
  // 数え方(画像は数えない)は、同期の知らせと同じにする
  await syncStatus.refresh();
  const outbox = await getOutbox();
  const queued = new Set(outbox.map(({ id }) => id));
  const unqueued = failedWrites.filter((id) => !queued.has(id)).length;
  if (outbox.length > 0 || unqueued > 0)
    return { kind: "unsent", count: syncStatus.pending + unqueued };
  return undefined;
}

// サインアウトする。サーバにこの端末を消してもらい、端末に保存したもの(メモ・カテゴリ・画像・送信待ち)を全部消して、
// 画面を読み込み直す(画面が持っているメモも消え、サインイン画面から始まる)。
// 先に送信待ちを送り、送れないものが残れば、消さずに unsent を返す(黙ってメモを消さないように)。
// discardUnsent なら、送れないものが残っていても消す(利用者が確かめた後)
// 端末のデータを扱えなくても、投げずに failed を返す(押したボタンを、押せないままにしないように)
export async function signOut({ discardUnsent = false } = {}): Promise<SignOutResult> {
  try {
    if (!discardUnsent) {
      const unsent = await sendAndCountUnsent();
      if (unsent) return unsent;
    }

    // 消した後に、受け取ったものが書き戻されないよう、同期を止めてから進める。サーバに伝えられなければ、再開する
    // (端末のデータを消せなかったときは、再開しない。消す前に、このタブの接続を閉じているため)
    await pauseSync();
    const failure = await tellServer();
    if (failure) {
      resumeSync();
      return failure;
    }
    await deleteDatabase();
  } catch (error) {
    console.error(error);
    return { kind: "failed" };
  }

  // ほかのタブは、この印が変わったのを見て読み込み直す(session.svelte.ts)
  session.requireSignIn();
  location.reload();
  return { kind: "ok" };
}
