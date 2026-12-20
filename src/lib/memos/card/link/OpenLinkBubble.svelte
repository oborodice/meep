<script lang="ts">
  import { keepFocus } from "../../../focus/keep-focus";
  import type { LinkBubble } from "./link-bubble.svelte";

  // 「リンクを開く」の吹き出しの見た目。いつ出すか・どこに置くかは、bubble(link-bubble.svelte.ts)が決める
  let { bubble }: { bubble: LinkBubble } = $props();
</script>

<!-- URL は吹き出しのすぐそばの本文に見えているため、吹き出しには出さない(読み上げ用の名前にだけ入れる)。
     新しいタブで開くことも、読み上げ用の名前で伝える(見た目は「↗」で伝わるため)。
     背景はカードより一段濃くし、本文と見分けやすくする -->
{#if bubble.current}
  {@const current = bubble.current}
  <a
    class="link absolute z-10 w-max rounded-box border border-line bg-base-200 px-3 py-1 text-sm shadow-sm"
    href={current.url}
    aria-label="リンクを開く（新しいタブ）: {current.url}"
    target="_blank"
    rel="noopener noreferrer"
    onpointerdown={keepFocus}
    onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
    onkeydown={bubble.closeOnEscape}
    {@attach bubble.attachBubble}
    {@attach (element) => bubble.place(element, current)}
  >
    リンクを開く ↗
  </a>
  <!-- 入力欄の説明にする案内(bubble.describe)。説明として読むだけにし、読み上げで見て回るときには出さない(hidden) -->
  <span id={bubble.hintId} hidden>Tab で「リンクを開く」に移れます</span>
{/if}
