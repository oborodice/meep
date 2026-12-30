<script module lang="ts">
  import type { Memo } from "#shared/memo";
  import { findById } from "../by-id";
  import { memos } from "./memos.svelte";

  // 出している知らせ(なければ null)。同じ文でも出し直せるよう、出すたびに新しいものにする
  let notice = $state.raw<{ text: string } | null>(null);

  function whatHappened(id: string): string {
    if (findById(memos.trashed, id)) return "ゴミ箱に移動されました";
    // カテゴリの画面から移された。知らせは、ほかの画面に移っても残るため、「この」とは言わない
    if (findById(memos.list, id)) return "別のカテゴリか未分類に移動されました";
    return "完全に削除されました";
  }

  // 並べるメモ(list)が変わるたびに、書き換える前に呼ぶものを返す(MemoList の $effect.pre)。
  // 本文を選んでいるカードが、ほかの端末・タブで消されるなら、そう知らせる(気付かずに打ち続けた続きは、どこにも残らないため)。
  // ここで削除したとき(「元に戻す」を出している)は知らせない。「元に戻す」を出さずに消えるもの(画像を端末に書けず空になった、
  // 足したばかりのメモ・メニューで消したカテゴリのメモ等)は見分けられず、本文を選んだままなら知らせてしまう
  // (メニューのボタンを押せば、ふつうは選択がそこへ移る。移らないと聞いている Safari では確かめていない)。初めて並べるとき(画面を移った)も、選んでいるのは前の画面のカードのため、知らせない。
  // 見ているカテゴリごと消されたときは、メモの変更が先に届いたときだけ知らせる。ほかの端末からの変更は、カテゴリを先に反映し(sync.ts)、
  // 全てのメモに移ってカードが消えるため、たいてい知らせない。ほかのタブからは、たいていメモが先に届く
  export function followTypedMemo(list: () => readonly Memo[]): () => void {
    let first = true;
    return () => {
      const shown = list();
      if (first) {
        first = false;
        return;
      }
      const active = document.activeElement;
      if (!active?.matches("textarea")) return;
      const id = active.closest<HTMLElement>("[data-memo-id]")?.dataset.memoId;
      if (id === undefined || id === memos.justTrashed || findById(shown, id)) return;
      notice = { text: `入力していたメモが、ほかの端末かタブで${whatHappened(id)}。` };
    };
  }
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import ClosableNotice from "../ui/ClosableNotice.svelte";
  import LiveRegion from "../ui/LiveRegion.svelte";

  // actionsCovered: 知らせがサイドバーの裏に隠れているか(その間は、中を Tab で選べなくする。Notices.svelte)
  let { actionsCovered = false }: { actionsCovered?: boolean } = $props();

  onDestroy(() => (notice = null));
</script>

<!-- 画面の下に重ねて出す知らせの1つ(Notices.svelte)。打っている人は、しばらく画面を見ないことがあるため、閉じるまで出しておく。
     打ち続けたキーで押さないよう、「閉じる」は選ばない。打つのをすぐ止められるよう、急ぎで読む -->
<LiveRegion shown={notice !== null} urgent>
  {#key notice}
    <ClosableNotice covered={actionsCovered} onclose={() => (notice = null)}>
      {notice?.text}
    </ClosableNotice>
  {/key}
</LiveRegion>
