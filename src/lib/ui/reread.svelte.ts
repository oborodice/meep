import { onReadable, readable } from "./readable";

// 出したままにする知らせを、確かめの画面・大きく見る画面(モーダルの dialog)が閉じたとき・止めていた所(inert)がまた使えるようになったときに読ませる。
// その間は、知らせが読み上げに出ず、出るようになっても読まれない(readable.ts)。
// そのため、間に変わった知らせは、出るようになったときに count を増やす。{#key} に渡し、文を入れ直して読ませる。
// その前に読んだ文に戻っていれば、増やさない(2度読まないように)。
// text: 知らせの文(出していなければ undefined)。region: 知らせの囲み(undefined を返すと、dialog だけを見る)。
// readAnyway: 読み上げに出ない間でも、変わった文は読まれるか。
// 部品を作るときに呼ぶ($effect を使うため)。しばらくすると消える知らせは、ShownFor の showWhenReadable で出す
export function rereadWhenReadable(
  text: () => string | undefined,
  region: () => Element | undefined,
  readAnyway: () => boolean = () => false,
): { readonly count: number } {
  let heard: string | undefined;
  let count = $state(0);
  // 知らせを作り直しても、文が同じなら動き直さないように、文だけを見る(閉じた直後に動き直すと、読ませる前に、読んだことにするため)
  const current = $derived(text());
  $effect(() => {
    const now = current;
    if (now === heard) return;
    const element = region();
    if (readable(element) || readAnyway()) {
      heard = now;
      return;
    }
    return onReadable(() => {
      heard = now;
      count++;
    }, element);
  });
  return {
    get count() {
      return count;
    },
  };
}
