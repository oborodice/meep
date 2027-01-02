import * as api from "#shared/api";
import { OUTDATED_STATUS } from "#shared/build";
import { getAllUnsent, getUnsaved } from "#shared/db";
import { inTime } from "#shared/time-limit";
import { viewer } from "../images/viewer/viewer.svelte";
import { memos } from "../memos/memos.svelte";
import { EditsHeldUpError } from "../storage/edit-locks";
import { markOutdated, pauseSync, resumeSync, syncNow } from "../sync/sync";
import { countOutbox } from "../sync/sync-status.svelte";
import { session } from "./session.svelte";
import { unfinishedSignOut } from "./unfinished-sign-out";

// サインアウトの結果は、2つしかない。ok なら、端末のデータを全部消し、画面を読み込み直している。
// ほかは、サインアウトせず、何も消していない(401 ならサインイン、409 なら更新をすれば、続けられる)。
// サーバの返事だけを失うと、済んだか分からない。failed にし、済んでいたと後で分かったら、そのときに全部消す
// (できなかったと伝えた後に書いたものも。session.svelte.ts)。消し終える前にタブが閉じた・消せなかったときも、次に開いたときに消す
// unsent は、送れていないものか、書く欄の書きかけが残っている(消してよいかを確かめる。count は送れていないメモ・カテゴリの数、
// images は送れていない画像があるか、drafts は書きかけの数(閉じたタブに残っているものも含む))。
// signInRequired は、サインアウトの間にサーバが 401 を返し、サインイン画面になった(送れていないものはサインインし直したら送る)か、
// サーバに伝えた後に、端末のデータを消せなかった。
// otherTab は、ほかのタブが応えず、待ちきれなかった(ブラウザに止められている等)。
// このタブで大きな画像を縮めていて、待ちきれなかったときも、これになる(しばらく待てばよいのは、同じため)。
// outdated はこの画面が古い(409)、failed はそれ以外(通信の失敗等)
export type SignOutResult =
  | { kind: "ok" }
  | { kind: "unsent"; count: number; images: boolean; drafts: number }
  | { kind: "signInRequired" }
  | { kind: "otherTab" }
  | { kind: "outdated" }
  | { kind: "failed" };

// サーバにこの端末を消してもらう。できなければ、その結果を返す
async function tellServer(): Promise<
  Extract<SignOutResult, { kind: "outdated" | "failed" }> | undefined
> {
  try {
    unfinishedSignOut.begin();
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
// カードの長すぎる本文も数えない(保存されていないことは、カードの知らせで伝えている)。
// ただし、どちらも、サイドバーを閉じている・ほかの画面を開いている等で赤字の知らせが見えず、気付かないうちに消えることはある
async function sendAndCountUnsent(): Promise<Unsent | undefined> {
  // ほかのタブで保存を待っている編集・添付している途中の画像も、積ませてから数える(積む前に消して、黙って失わないように)
  // 書けなかった書き込み(メモ・カテゴリ・書きかけ)は、送信待ちにもないため、送れていないものとして足して数える
  let failedWrites = await memos.saveAllTabs();
  await inTime(sendUnsent(), SEND_WAIT_MS, () => {});
  // 送る間に、ほかのタブで画像を付け始めている・端末に書けなくなっていることがあるため、もう一度待つ(添付し終えるまで・知らされるまで、数えられないため)。
  // 書けなかった書き込みがあれば、どのみち確かめるため、また同じだけ待たせない。
  // 送る間に 401 を受けていたら、もう続けないため、待たない(サインインし直した後のサインアウトと重ならないように)
  if (failedWrites.length === 0 && session.signingOut) failedWrites = await memos.saveAllTabs();
  const { outbox, drafts, unsaved } = await getAllUnsent();
  // まだ残っている文字(受け取れない・端末に書けない・待つ間に閉じたタブが残した)も、書けなかったものとして数える。
  // 空にして離れたメモの印だけ(空にしたことは、もう保存した)なら数えない(空のメモが残るだけで、失うものがないため)
  const unsavedIds = unsaved.filter(({ text }) => text !== undefined).map(({ id }) => id);
  const stored = new Set([...outbox, ...drafts].map(({ id }) => id));
  // 端末に残っていない書きかけ(一度も書けていない・本文がなく、画像が入らない)も、ここに入る(メモと見分けられず、送れていないメモとして数える)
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

async function tellAndDelete(): Promise<SignOutResult> {
  // 消した後に、受け取ったものが書き戻されないよう、同期を止めてから進める。サインアウトしなければ、再開する
  await pauseSync();
  // ここまでに 401 を受けたら、サインインし直した後でも、続けない(requireSignIn が下ろす)
  if (!session.signingOut) {
    resumeSync();
    return { kind: "signInRequired" };
  }
  const failure = await tellServer();
  // 印が消えていれば、返事を待つ間に、ほかのタブがサインアウトを終え、サインインし直している(このタブが止められていた等)。
  // サインインし直した端末のデータを消さないように、やめる
  if (failure || !unfinishedSignOut.exists) {
    resumeSync();
    return failure ?? { kind: "failed" };
  }
  await session.finishSignOut();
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
// (通信は shared/api.ts、編集は EditsHeldUpError、送るのは SEND_WAIT_MS、端末のデータを消すのは deleteDatabase が打ち切る)
export async function signOut({
  discard = false,
}: { discard?: boolean } = {}): Promise<SignOutResult> {
  // オフラインと分かっていれば、サーバに伝えられないため、残っているものも確かめずにやめる
  if (!navigator.onLine) return { kind: "failed" };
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
