// 端末の結合テストで、値が変わったことが画面に伝わるか($state になっているか)を確かめるための補助。
// $effect はファイル名に .svelte. を含むファイルでしか書けないため、ここに置く。
// 確かめるファイルを読み込み直す(vi.resetModules)テストでは、これも一緒に読み込み直す。
// Svelte も読み込み直されて別のものになり、古い方の $effect では、新しい方の $state の変化を受け取れないため
import { flushSync } from "svelte";

export { flushSync };

// read が読む値を $effect で見張り、見張りが動くたびに読んだ値を並べて返す(最初の1回を含む)。
// 値を変えた後は flushSync() を呼ぶと、見張りがすぐに動く
export function watch<T>(read: () => T): T[] {
  const seen: T[] = [];
  $effect.root(() => {
    $effect(() => {
      seen.push(read());
    });
  });
  flushSync();
  return seen;
}

// read で読む状態が変わって、前の画面を片付ける最中に、act を1度呼ぶ(消える部品の onDestroy と同じく、状態を読むと変わる前の値が返る)
export function whenTornDown(read: () => unknown, act: () => void): void {
  let ran = false;
  $effect.root(() => {
    $effect(() => {
      read();
      return () => {
        if (!ran) act();
        ran = true;
      };
    });
  });
  flushSync();
}
