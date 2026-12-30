import { waitsForUser } from "#shared/api";
import { CHANGE_CHANNELS, type ChangeNotice } from "#shared/change-notice";
import { getUnsaved } from "#shared/db";
import { sendAll } from "#shared/send";
import { takeUpJustTyped } from "#shared/take-up-just-typed";

// 画面がなくなったときに頼まれ、保存し終えずに残った文字を端末の行に重ねてから、送信待ちを送る。
// 重ねる決まりは、画面を開いたときと同じ(takeUpJustTyped)。古いものは、次に画面を開いて受け取った後に重なる。
// 空にして離れたメモ(leftEmpty)だけは、残しておく。消すのは、サーバの変更を受け取ってからで、受け取らないここではできず、
// 空にしたことだけを送ると、次に画面を開くまで、ほかの端末に空のメモが残るため。
// オフラインでも重ねておく(オフラインで直したときと同じく送信待ちに入り、つながったら Background Sync で送る)。
// 端末から読めなければ、送信待ちも読めないため、送らずにやめる(重ねるのを書けなかっただけなら、文字は残り、送信待ちは送る)。
// 失敗しても投げない(message では、ブラウザは起こし直さない。残ったものは、次に画面を開いたときに送る)
export async function sendLeft(): Promise<void> {
  try {
    await Promise.all([takeUp("memos"), takeUp("categories")]);
    await sendAll();
  } catch (error) {
    if (!waitsForUser(error)) console.error(error);
  }
}

// 開いている画面があれば(ほかのタブ・すぐ開き直した画面)、変わった行を知らせる。古い行のまま出して、その上で直さないように
async function takeUp(store: keyof typeof CHANGE_CHANNELS): Promise<void> {
  const leftEmpty = (await getUnsaved()).filter((item) => item.leftEmpty).map(({ id }) => id);
  const saved = await takeUpJustTyped(store, new Set(leftEmpty));
  if (saved.length === 0) return;
  const channel = new BroadcastChannel(CHANGE_CHANNELS[store]);
  channel.postMessage({ saved, deleted: [] } satisfies ChangeNotice);
  channel.close();
}
