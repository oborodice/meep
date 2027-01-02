<script lang="ts">
  import { keepFocus } from "../../../focus/keep-focus";
  import { BUBBLE_FRAME } from "../../../ui/tooltip";
  import type { LinkBubble } from "./link-bubble.svelte";

  // 「リンクを開く」の吹き出しの見た目。いつ出すか・どこに置くかは、bubble(link-bubble.svelte.ts)が決める
  let { bubble }: { bubble: LinkBubble } = $props();
</script>

<!-- URL は吹き出しのすぐそばの本文に見えているため、吹き出しには出さない(読み上げ用の名前にだけ入れる)。
     新しいタブで開くことも、読み上げ用の名前で伝える(見た目は「↗」で伝わるため)。
     背景はカードより一段濃くし、本文と見分けやすくする。
     指で触る端末(スマホ)では、本文を覆わないよう見た目は変えず、押せる所の高さだけを、透明な広がり(before)で、指で押す大きさ
     (app.css の touch。44px)にする。足りない 14px は、カーソルの行の側へは 3px、反対の側へは 11px に分ける。
     カーソルの行の側へ広げると、URL を押し直してカーソルを動かすつもりで、リンクが開くため。反対の側へ 14px 全部を広げると、
     一覧の一番上のメモで書く欄の「画像を添付」に、本文の最後から2行目で折りたたむボタンに掛かるため。広がりは枠(1px)の内側から測るため、1px 多く外へ出す。
     それでも、折りたたむボタンには、文字の高いフォントで掛かる(スマホの Roboto の高さで 1px。フォントの高さだけをまねて、2026-12-30に測った)。
     「画像を添付」にも、さらに文字の高いフォント(Noto Sans 等)では掛かる(1〜2px)。
     重ねる順(z-index)は付けない。広がりが、すぐ下の画像の「×」や折りたたむボタンに重なる所は、後に続くボタンが手前になって受ける -->
{#if bubble.current}
  {const current = $derived(bubble.current)}
  <a
    class={[
      BUBBLE_FRAME,
      "link absolute w-max px-3 py-1 text-sm",
      "not-pointer-fine:before:absolute not-pointer-fine:before:-inset-x-px",
      current.lastLine
        ? "not-pointer-fine:before:-top-3 not-pointer-fine:before:-bottom-1"
        : "not-pointer-fine:before:-top-1 not-pointer-fine:before:-bottom-3",
    ]}
    href={current.url}
    aria-label="リンクを開く（新しいタブ）: {current.url}"
    target="_blank"
    rel="noopener noreferrer"
    onpointerdown={keepFocus}
    onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
    onkeydown={bubble.closeOnEscape}
    {@attach bubble.attachBubble}
    {@attach bubble.followTextarea}
    {@attach (element) => bubble.place(element, current)}
  >
    リンクを開く ↗
  </a>
  <!-- 入力欄の説明にする案内(bubble.describe)。説明として読むだけにし、読み上げで見て回るときには出さない(hidden) -->
  <span id={bubble.hintId} hidden>Tab で「リンクを開く」に移れます</span>
{/if}
