import * as api from "#shared/api";
import { getImage, putReceivedImage } from "#shared/db";
import { type ImageKind, isImageType } from "#shared/image";

// 読んでいる途中の読み込み(画像の ID と大きさごと。画像は1つのメモにだけ付くため、メモの ID は分けなくてよい)
const inFlight = new Map<string, Promise<Blob | undefined>>();

// 画像を出すときの読み方。サムネイルも大きい画像も、いつもここを通す(端末での置き場所を、端末の保存だけにするため)。
// 端末の保存にあればそれを返し、なければサーバから読んで、端末に残してから返す。
// サーバにもまだない(ほかの端末で付けて、まだ届いていない)・受け付ける形式の画像ではない返事が来たなら undefined。いつ読み直すかは、出す画面が決める。
// 利用者の操作を待つ失敗は throwIfWaitsForUser(#shared/api)のとおりに投げ、ほかの失敗(500等・通信の失敗)も投げる
// memoId: 画像が付いているメモ。読んでいる間に、そのメモから外れたら、端末に残さない(putReceivedImage)。
// 読んでいる途中に同じ画像を頼まれたら(大きく見る画面の表示と保存のボタン等)、読み直さずに、途中の読み込みの結果を返す
// (サーバから2回落とさないように)。読み終えたら(失敗しても)忘れ、次はまた読む
export function loadImage(memoId: string, id: string, kind: ImageKind): Promise<Blob | undefined> {
  const key = `${id}/${kind}`;
  let loading = inFlight.get(key);
  if (!loading) {
    loading = read(memoId, id, kind).finally(() => inFlight.delete(key));
    inFlight.set(key, loading);
  }
  return loading;
}

async function read(memoId: string, id: string, kind: ImageKind): Promise<Blob | undefined> {
  const stored = await getImage(id, kind);
  if (stored) return stored;

  const received = await api.getImage(id, kind);
  // 空のものと、受け付ける形式ではないものは、サーバの返事ではない(途中の何かが、空の 200 や、ログイン等のページを返した。
  // サーバは、どの画像も、受け取ったときに確かめた形式を付けて返す)。端末に残すと、壊れたまま読み直さなくなるため、ないものとして扱う。
  // 聞いている間に、端末に書き終えていることがある(付けた画像を、メモと一緒に書けずに書き直したとき。memos.svelte.ts)
  if (!received?.size || !isImageType(received.type)) return getImage(id, kind);
  // 端末に残せなくても(容量の不足等)、読めた画像は出す。次に出すときに、また読みに行く
  await putReceivedImage(memoId, id, kind, received).catch(console.error);
  return received;
}
