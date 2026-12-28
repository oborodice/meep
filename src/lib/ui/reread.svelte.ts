import { dialogOpen, onDialogsClosed } from "./open-dialogs";

// 出したままにする知らせを、確かめの画面・大きく見る画面(モーダルの dialog)が閉じたときに読ませる。
// 開いている間は、後ろにある知らせが読み上げに出ず、閉じても読まれない。
// そのため、開いている間に変わった知らせは、全て閉じたときに count を増やす。{#key} に渡し、文を入れ直して読ませる。
// 開く前に読んだ文に戻っていれば、増やさない(2度読まないように)。
// text: 知らせの文(出していなければ undefined)。readAnyway: dialog が開いていても、変わった文は読まれるか。
// 部品を作るときに呼ぶ($effect を使うため)。しばらくすると消える知らせは、ShownFor の showWhenReadable で出す
export function rereadAfterDialogs(
  text: () => string | undefined,
  readAnyway: () => boolean = () => false,
): { readonly count: number } {
  let heard: string | undefined;
  let count = $state(0);
  // 知らせを作り直しても、文が同じなら動き直さないように、文だけを見る(閉じた直後に動き直すと、読ませる前に、読んだことにするため)
  const current = $derived(text());
  $effect(() => {
    const now = current;
    if (now === heard) return;
    if (!dialogOpen() || readAnyway()) {
      heard = now;
      return;
    }
    return onDialogsClosed(() => {
      heard = now;
      count++;
    });
  });
  return {
    get count() {
      return count;
    },
  };
}
