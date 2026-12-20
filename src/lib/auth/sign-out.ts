import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { deleteDatabase, getOutbox } from "#shared/db";
import { memos } from "../memos/memos.svelte";
import { markOutdated, pauseSync, resumeSync, syncNow } from "../sync/sync";
import { reloadPage } from "../reload";
import { syncStatus } from "../sync/sync-status.svelte";
import { session } from "./session.svelte";

// サインアウトの結果。ok のときは、画面を読み込み直している。
// unsent は、送れていないものが残っている(消してよいかを確かめる。count はメモ・カテゴリの数で、画像だけなら 0。
// signedOutOnServer は、サーバに伝えた後に見つかった(サーバではサインアウトが済んでいる。keepUnsent を参照))。
// signInRequired は、送る間にサーバが 401 を返し、サインイン画面になった(何も消さず、送れていないものはサインインし直したら送る)。
// signedInElsewhere は、サーバに伝えた後に、ほかのタブでサインインし直された(何も消さず、同期を再開する)。
// outdated はこの画面が古い(409)、failed はそれ以外(通信の失敗・端末のデータを消せなかった等)。ok 以外では、読み込み直さない
export type SignOutResult =
  | { kind: "ok" }
  | { kind: "unsent"; count: number; signedOutOnServer?: true }
  | { kind: "signInRequired" }
  | { kind: "signedInElsewhere" }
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

type Unsent = Extract<SignOutResult, { kind: "unsent" }>;

// 全てのタブの編集を端末に書き終えるのを待ってから、送れていないものを数える(残らなければ undefined)。
// send なら、数える前に送信待ちを送る
async function countUnsent({ send }: { send: boolean }): Promise<Unsent | undefined> {
  // ほかのタブで保存を待っている編集も、積ませてから数える(積む前に消して、黙って失わないように)
  // 書けなかった書き込み(メモ・カテゴリ)は、送信待ちにもないため、送れていないものとして足して数える
  const failedWrites = await memos.saveAllTabs();
  if (send) await syncNow();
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
// discardUpTo(利用者が消してよいと確かめた、送れていないメモ・カテゴリの数)を渡すと、送れないものが残っていても消す。
// ただし、確かめた後に増えていれば、消さずに unsent を返す(確かめていないものまで消さないように)
// 端末のデータを扱えなくても、投げずに failed を返す(押したボタンを、押せないままにしないように)
export async function signOut({
  discardUpTo,
}: { discardUpTo?: number } = {}): Promise<SignOutResult> {
  try {
    if (discardUpTo === undefined) {
      const unsent = await countUnsent({ send: true });
      // 401 でいつもの画面は隠れているため、確かめずにやめる(隠れた中で確かめの画面を開くと、サインイン画面まで操作できなくなる)
      if (session.signInRequired) return { kind: "signInRequired" };
      if (unsent) return unsent;
    }

    // 消した後に、受け取ったものが書き戻されないよう、同期を止めてから進める。サーバに伝えられなければ、再開する
    // (端末のデータを消せなかったときは、再開しない。消す前に、このタブの接続を閉じているため)
    await pauseSync();
    const signIns = session.signInsElsewhere;
    const failure = await tellServer();
    if (failure) {
      resumeSync();
      return failure;
    }
    // サーバに伝える間に、ほかのタブで打った編集は、数えた後に積まれるため、消す前にもう一度数える(黙って消さないように)。
    // サーバではもうサインアウトしているため、送らない。確かめの答えを待つ間は、同期も止めたままにする
    // (再開すると 401 でサインイン画面になり、確かめの画面が隠れるため)。
    // 消してよいと確かめた後でも、確かめの答えを待つ間・サーバに伝える間に打った編集があるため、数え直す
    const unsent = await countUnsent({ send: false });
    // サーバに伝えた後に、ほかのタブが 401 を受けてサインインし直していたら、消さずにやめる。消すと、どのタブも
    // サインアウトになるのに、サインインし直した端末の行がサーバに残るため。Cookie はタブ同士で共有するため、
    // このタブもサインインし直した端末として使い続けられる(送れていないものも、再開した同期で送る)
    if (session.signInsElsewhere !== signIns) {
      resumeSync();
      return { kind: "signedInElsewhere" };
    }
    if (unsent && (discardUpTo === undefined || unsent.count > discardUpTo))
      return { ...unsent, signedOutOnServer: true };
    await deleteDatabase();
  } catch (error) {
    console.error(error);
    return { kind: "failed" };
  }

  // ほかのタブは、この印が変わったのを見て読み込み直す(session.svelte.ts)
  session.signedOut();
  reloadPage();
  return { kind: "ok" };
}

// サーバではサインアウトが済んだ後に、送れていないものが見つかり、消さないことにしたとき(signedOutOnServer の確かめをやめた)。
// メモは消さずに残し、サインイン画面を出す(メモの画面は裏に残す。App.svelte)。送るにはサインインし直すしかないことを、
// 画面で分かるようにするため。同期は止めたままにし、サインインし直したときに再開して送る(SignInForm.svelte)
export function keepUnsent(): void {
  session.requireSignIn();
}
