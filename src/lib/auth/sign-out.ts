import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { clearAll, getOutbox } from "#shared/db";
import { pauseSync, resumeSync, syncNow } from "../sync/sync";
import { syncStatus } from "../sync/sync-status.svelte";
import { session } from "./session.svelte";

// サインアウトの結果。ok のときは、画面を読み込み直している。
// unsent は、送れていないものが残っている(消してよいかを確かめる。count はメモ・カテゴリの数で、画像だけなら 0)。
// outdated はこの画面が古い(409)、failed はそれ以外(通信の失敗等)。unsent・outdated・failed では、何も消していない
export type SignOutResult =
  | { kind: "ok" }
  | { kind: "unsent"; count: number }
  | { kind: "outdated" }
  | { kind: "failed" };

// サーバにこの端末を消してもらう。できなければ、その結果を返す
async function tellServer(): Promise<SignOutResult | undefined> {
  try {
    const response = await api.signOut();
    if (response.status === OUTDATED_STATUS) {
      syncStatus.setOutdated();
      return { kind: "outdated" };
    }
    if (!response.ok) throw new Error(`Failed to log out (${response.status})`);
    return undefined;
  } catch (error) {
    console.error(error);
    return { kind: "failed" };
  }
}

// サインアウトする。サーバにこの端末を消してもらい、端末に保存したもの(メモ・カテゴリ・画像・送信待ち)を全部消して、
// 画面を読み込み直す(画面が持っているメモも消え、サインイン画面から始まる)。
// 先に送信待ちを送り、送れないものが残れば、消さずに unsent を返す(黙ってメモを消さないように)。
// discardUnsent なら、送れないものが残っていても消す(利用者が確かめた後)
export async function signOut({ discardUnsent = false } = {}): Promise<SignOutResult> {
  if (!discardUnsent) {
    await syncNow();
    // 数え方(画像は数えない)は、同期の知らせと同じにする
    await syncStatus.refresh();
    if ((await getOutbox()).length > 0) return { kind: "unsent", count: syncStatus.pending };
  }

  // 消した後に、受け取ったものが書き戻されないよう、同期を止めてから進める。サインアウトできなければ、再開する
  await pauseSync();
  const failure = await tellServer();
  if (failure) {
    resumeSync();
    return failure;
  }

  await clearAll();
  session.requireSignIn();
  location.reload();
  return { kind: "ok" };
}
