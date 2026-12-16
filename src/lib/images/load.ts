import * as api from "#shared/api";
import { getImage, putReceivedImage } from "#shared/db";
import type { ImageKind } from "#shared/image";

// 画像を出すときの読み方。サムネイルも大きい画像も、いつもここを通す(端末での置き場所を、端末の保存だけにするため)。
// 端末の保存にあればそれを返し、なければサーバーから読んで、端末に残してから返す。
// サーバーにもまだない(ほかの端末で付けて、まだ届いていない)なら undefined。いつ読み直すかは、出す画面が決める。
// サインインが要る(401)なら UnauthorizedError、画面が古い(409)なら OutdatedError を投げ、ほかの失敗(500等・通信の失敗)も投げる
export async function loadImage(id: string, kind: ImageKind): Promise<Blob | undefined> {
  const stored = await getImage(id, kind);
  if (stored) return stored;

  const received = await api.getImage(id, kind);
  if (!received) return undefined;
  // 端末に残せなくても(容量の不足等)、読めた画像は出す。次に出すときに、また読みに行く
  await putReceivedImage(id, kind, received).catch(console.error);
  return received;
}
