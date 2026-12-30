import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { DeleteHeldUpError, deleteDatabase, getAllUnsent, getUnsaved } from "#shared/db";
import { inTime } from "#shared/time-limit";
import { viewer } from "../images/viewer/viewer.svelte";
import { memos } from "../memos/memos.svelte";
import { EditsHeldUpError } from "../storage/edit-locks";
import { markOutdated, pauseSync, resumeSync, syncNow } from "../sync/sync";
import { reloadPage } from "../reload";
import { countOutbox } from "../sync/sync-status.svelte";
import { session } from "./session.svelte";

// サインアウトの結果は、2つしかない。ok なら、端末のデータを全部消し、画面を読み込み直している。
// ほかは、サインアウトせず、何も消していない(401 ならサインイン、409 なら更新をすれば、続けられる)。
// どちらにもならないことが3つある。サーバではサインアウトが済んだのに、端末にデータが残る:
// - 端末のデータを消せなかった(tellAndDelete の終わり)
// - サーバの返事だけを失った(failed になる)
// - サーバに伝えてから消すまでの間に、タブが閉じた・読み込み直された
// unsent は、送れていないものか、書く欄の書きかけが残っている(消してよいかを確かめる。count は送れていないメモ・カテゴリの数、
// images は送れていない画像があるか、drafts は書きかけの数(閉じたタブに残っているものも含む))。
// signInRequired は、サインアウトの間にサーバが 401 を返し、サインイン画面になった(送れていないものはサインインし直したら送る)。
// signedInElsewhere は、サーバに伝えた後に、ほかのタブでサインインし直された。
// otherTab は、ほかのタブが応えず、待ちきれなかった(ブラウザに止められている等。端末のデータを消すのを待たされたときも)。
// このタブで大きな画像を縮めていて、待ちきれなかったときも、これになる(しばらく待てばよいのは、同じため)。
// outdated はこの画面が古い(409。端末のデータを消せず、接続を閉じたときも)、failed はそれ以外(通信の失敗等)
export type SignOutResult =
  | { kind: "ok" }
  | { kind: "unsent"; count: number; images: boolean; drafts: number }
  | { kind: "signInRequired" }
  | { kind: "signedInElsewhere" }
  | { kind: "otherTab" }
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

export type Unsent = Extract<SignOutResult, { kind: "unsent" }>;

// 数える前に、送信待ちを送るのを待つ長さ。過ぎたら、送り続けたまま、残っているものを数える(何枚もの画像を送る間・ほかのタブか
// Service Worker が送っている間、画面を何分も使えないままにしないように)。画像のほかの1つの通信に待つ長さと同じにする
export const SEND_WAIT_MS = api.API_TIMEOUT_MS;

async function sendUnsent(): Promise<void> {
  // 閉じたタブが保存し終えずに残した文字と、閉じる前に外した画像は、受け取った後に、重なる・外れる(ほかの端末の新しい変更を戻さないように)ため、もう一度送る
  const sendsAgain = (await getUnsaved()).length > 0 || memos.removalWaits;
  if ((await syncNow()) === "done" && sendsAgain) await syncNow();
}

// 全てのタブの編集を端末に書き終えるのを待ち、送信待ちを送ってから、送れていないものと書きかけを数える(残らなければ undefined)。
// 保存せずに欄に残っているカテゴリの名前(長すぎる・書いている途中)は、わざと数えない(短い1行で、すぐ打ち直せるため)。
// ただし、サイドバーを閉じていると赤字の知らせも見えず、気付かないうちに消えることはある。
// カードの長すぎる本文は、残っている文字(unsaved)として数える
async function sendAndCountUnsent(): Promise<Unsent | undefined> {
  // ほかのタブで保存を待っている編集・縮めている途中の画像も、積ませてから数える(積む前に消して、黙って失わないように)
  // 書けなかった書き込み(メモ・カテゴリ・書きかけ)は、送信待ちにもないため、送れていないものとして足して数える
  let failedWrites = await memos.saveAllTabs();
  await inTime(sendUnsent(), SEND_WAIT_MS, () => {});
  // 送る間に、ほかのタブで画像を付け始めている・端末に書けなくなっていることがあるため、もう一度待つ(縮め終えるまで・知らされるまで、数えられないため)。
  // 書けなかった書き込みがあれば、どのみち確かめるため、また同じだけ待たせない。
  // 送る間に 401 を受けていたら、もう続けないため、待たない(サインインし直した後のサインアウトと重ならないように)
  if (failedWrites.length === 0 && session.signingOut) failedWrites = await memos.saveAllTabs();
  const { outbox, drafts, unsaved } = await getAllUnsent();
  // まだ残っている文字(受け取れない・端末に書けない・待つ間に閉じたタブが残した)も、書けなかったものとして数える。
  // 空にして離れたメモの印だけ(空にしたことは、もう保存した)なら数えない(空のメモが残るだけで、失うものがないため)
  const unsavedIds = unsaved.filter(({ text }) => text !== undefined).map(({ id }) => id);
  const stored = new Set([...outbox, ...drafts].map(({ id }) => id));
  // 一度も書けていない書きかけも、ここに入る(メモと見分けられず、送れていないメモとして数える)
  const unstored = [...new Set([...failedWrites, ...unsavedIds])].filter((id) => !stored.has(id));
  if (stored.size === 0 && unstored.length === 0) return undefined;
  // 数え方(画像は数えない)は、同期の知らせと同じにする
  const pending = countOutbox(outbox);
  return {
    kind: "unsent",
    count: pending.ids.size + unstored.length,
    images: pending.images,
    drafts: drafts.length,
  };
}

// サーバに伝えた後、端末のデータを消せなかったときの結果。otherTab なら、消すのをほかのタブに待たされている(閉じれば、消し終えて、画面を読み込み直す)
let deleteFailure: Extract<SignOutResult, { kind: "otherTab" | "outdated" }> | undefined;

async function tellAndDelete(): Promise<SignOutResult> {
  // 消した後に、受け取ったものが書き戻されないよう、同期を止めてから進める。サインアウトしなければ、再開する
  // (端末のデータを消せなかったときは、接続を閉じているため、再開しない)
  await pauseSync();
  // ここまでに 401 を受けたら、サインインし直した後でも、続けない(requireSignIn が下ろす)
  if (!session.signingOut) {
    resumeSync();
    return { kind: "signInRequired" };
  }
  const signIns = session.signInsElsewhere;
  const failure = await tellServer();
  // サーバに伝えた後に、ほかのタブが 401 を受けてサインインし直していたら、消さずにやめる。消すと、どのタブも
  // サインアウトになるのに、サインインし直した端末の行がサーバに残るため。このタブの返事が
  // サインインし直した Cookie も消していれば、次の通信の 401 でサインイン画面になる(データは残る)
  const signedInElsewhere = session.signInsElsewhere !== signIns;
  if (failure || signedInElsewhere) {
    resumeSync();
    return failure ?? { kind: "signedInElsewhere" };
  }

  // ほかのタブは、この印が変わったのを見て読み込み直す(session.svelte.ts)
  // 消すのを待たされている間に、ほかのタブでサインインし直していたら、印は残し、このタブだけ読み込み直す
  const finish = () => {
    if (session.signInsElsewhere === signIns) session.signedOut();
    reloadPage();
  };
  try {
    await deleteDatabase(finish);
  } catch (error) {
    // サーバではサインアウトが済み、端末のデータだけが残った。接続は閉じていて、画面は古いことになっている(deleteDatabase)。
    // ほかのタブに待たされているなら、閉じるよう伝える(閉じれば、消し終えて finish に進む)。ほかは、更新すると、401 でサインイン画面になる
    console.error(error);
    return (deleteFailure = {
      kind: error instanceof DeleteHeldUpError ? "otherTab" : "outdated",
    });
  }
  finish();
  return { kind: "ok" };
}

// 残っているものがあれば、確かめてもらう。なければ、サーバに伝えて消す
async function countThenDelete(): Promise<SignOutResult> {
  const unsent = await sendAndCountUnsent();
  if (unsent) return navigator.onLine ? unsent : { kind: "failed" };
  return tellAndDelete();
}

// サインアウトする。サーバにこの端末を消してもらい、端末に保存したもの(メモ・カテゴリ・画像・送信待ち・書きかけ)を全部消して、
// 画面を読み込み直す(画面が持っているメモも消え、サインイン画面から始まる)。
// 先に送信待ちを送り、送れないものか書きかけが残れば、サーバに伝えずに unsent を返す(黙ってメモを消さないように)。
// discard(利用者が消してよいと確かめた)なら、送らず、数えずに進める(このタブがもう送っている最中のものだけは待つ。pauseSync)。
// 数えるのは1度だけで、サーバに伝えた後も、もう確かめない。
// そのため、数えた後にほかのタブで書いたものは、確かめの答えを待つ間のものも、一緒に消える。
// 終わるまで、このタブは使えなくする(session.signingOut。SigningOut.svelte)ため、ほかのタブと、応えない通信は、待ち続けない
// (通信は shared/api.ts、編集は EditsHeldUpError、送るのは SEND_WAIT_MS、端末のデータを消すのは deleteDatabase が打ち切る)。
// 例外は、消すのを待たされたまま読み込み直した後。データベースを開けず、待たせているタブが閉じるまで続く
export async function signOut({
  discard = false,
}: { discard?: boolean } = {}): Promise<SignOutResult> {
  // オフラインと分かっていれば、サーバに伝えられないため、残っているものも確かめずにやめる
  if (!navigator.onLine) return { kind: "failed" };
  // 押し直しても、接続を閉じていて数えられないため、前と同じことを伝える
  if (deleteFailure) return deleteFailure;
  session.signingOut = true;
  // 画像を押した後、大きく見る画面をまだ読み込んでいたら、開くのをやめる(使えなくした画面の上に、遅れて重なるため)
  viewer.close();
  const ending = discard ? tellAndDelete() : countThenDelete();
  const result = await ending.catch((error: unknown): SignOutResult => {
    console.error(error);
    return { kind: error instanceof EditsHeldUpError ? "otherTab" : "failed" };
  });
  const signInExpired = !session.signingOut;
  session.signingOut = false;
  // 401 でいつもの画面が隠れたら、ほかの結果は伝えない(隠れた中で確かめの画面を開くと、サインイン画面まで操作できなくなる)
  return signInExpired ? { kind: "signInRequired" } : result;
}
