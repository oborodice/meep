<script module lang="ts">
  // 付ける先1つの分。理由は初めの1つだけを出し、続けて来たら、ほかにもあることだけを伝える(枚数だけ並べると、画面からあふれるため)
  type Entry = {
    readonly key: string;
    readonly target: string;
    readonly message: string;
    readonly more: boolean;
  };
  // 来た順。出すのは初めの1つだけにし、残りは、あることだけを伝えて、閉じたら次を出す(続けて並べると、どのメモの理由か見分けにくいため)
  let entries = $state.raw<readonly Entry[]>([]);

  // 選んだ画像を付けられなかったことの伝え方。付けるカード・書く欄が消えた後に使う(Attachments の leaveScreen)。
  // key: 付ける先を見分けるもの(メモの ID 等。同じ名前のメモを分け、同じメモの分はまとめる)。
  // target: 付ける先の名前(知らせは、ほかの画面に移った後にも出るため)
  export function tellNotAttached(key: string, target: string): (message: string) => void {
    return (message) => {
      entries = entries.some((entry) => entry.key === key)
        ? entries.map((entry) => (entry.key === key ? { ...entry, more: true } : entry))
        : [...entries, { key, target, message, more: false }];
    };
  }
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import ClosableNotice from "../../ui/ClosableNotice.svelte";
  import LiveRegion from "../../ui/LiveRegion.svelte";
  import { rereadWhenReadable } from "../../ui/reread.svelte";

  // actionsCovered: 知らせがサイドバーの裏に隠れているか(その間は、中を Tab で選べなくする。Notices.svelte)
  let { actionsCovered = false }: { actionsCovered?: boolean } = $props();

  const shown = $derived(entries.at(0));
  const others = $derived(entries.length > 1);
  let region = $state<HTMLElement>();
  // 確かめの画面・大きく見る画面の後ろ・サインイン画面の裏で変わった分は、読めるようになったときに文を入れ直して読ませる。文の代わりに、文の元を渡して比べさせる
  const reread = rereadWhenReadable(
    () => JSON.stringify([shown, others]),
    () => region,
  );

  onDestroy(() => (entries = []));
</script>

<!-- 画面の下に重ねて出す知らせの1つ(Notices.svelte)。画像が付いていないことは、ほかに見て分かる所がないため、閉じるまで出しておく。
     続けて来た分は、出し直さずに書き足す(出し直すと、選んでいた「閉じる」が消えるため) -->
<LiveRegion shown={entries.length > 0} urgent bind:element={region}>
  <!-- 閉じて次のメモの分を出すときは、新しい知らせにする(続けて2度押しても、2度目で次の分まで閉じないように。stray-press.ts) -->
  {#key shown?.key}
    <ClosableNotice covered={actionsCovered} onclose={() => (entries = entries.slice(1))}>
      <!-- 入れ直すのは文だけにする(「閉じる」ごと入れ直すと、選んでいたときに選択が落ちるため) -->
      {#key reread.count}
        {#if shown}
          <span class="block">
            {shown.target}に添付できなかった画像があります。{shown.message}
            {#if shown.more}<span>ほかにもあります。</span>{/if}
          </span>
        {/if}
        {#if others}
          <span class="block">ほかのメモにも、添付できなかった画像があります。</span>
        {/if}
      {/key}
    </ClosableNotice>
  {/key}
</LiveRegion>
