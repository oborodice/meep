<script lang="ts">
  import { autosize } from "../../autosize";
  import { Collapsible } from "./collapsible.svelte";
  import { LinkBubble } from "./link-bubble.svelte";
  import { isBlank, isTooLong, lengthLabel, type Memo } from "#shared/memo";
  import { memos } from "../memos.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import WaitingMark from "../../sync/WaitingMark.svelte";

  let { memo }: { memo: Memo } = $props();
  let article: HTMLElement;
  let textarea: HTMLTextAreaElement;

  // 長い本文は、この行数で止めて折りたたむ
  const collapsible = new Collapsible(10);
  const bubble = new LinkBubble();

  // 本文が変わったとき(入力・ほかの端末やタブからの変更)に確かめ直す。
  // ほかからの変更では入力のイベントが起きず、高さも合わせ直されないため、ここで合わせる
  $effect(() => {
    void memo.body;
    collapsible.measure();
  });

  // 本文を空(空白・改行だけを含む)にして入力欄から離れたら、カードを消す(Keep と同じ)。
  // 入力中は消さない。全部消して書き直す途中でカードが消えると困るため
  function removeIfBlank() {
    if (isBlank(memo.body)) memos.deleteForever(memo.id);
  }

  // 入力欄から離れずにタブを閉じると blur が起きず、空のカードが残るため、閉じるときも同じように片付ける
  function onpagehide() {
    if (document.activeElement === textarea) removeIfBlank();
  }
</script>

<svelte:window {onpagehide} />
<!-- カーソルの移動(クリック・矢印キー・入力)は、どれも選択の変化として知らされる -->
<svelte:document onselectionchange={() => bubble.update()} />

<article class="card bg-base-100 border border-base-300" bind:this={article}>
  <!-- 余白は daisyUI の既定(1.5rem)より詰める(カードが縦に大きくなりすぎ、スマホでは本文の幅も狭くなるため) -->
  <div class="card-body gap-2 p-4">
    <!-- 長すぎる本文は端末には保存するが、サーバーが受け付けないため送れない。短くすれば送られる。
         本文が長いので、気付けるよう本文より上に出す -->
    {#if isTooLong(memo.body)}
      <p class="text-sm text-error" role="alert">
        長すぎるため送れません({lengthLabel(memo.body)})。短くすると送られます
      </p>
    {/if}
    <div class="flex items-start gap-2">
      <!-- 「リンクを開く」は入力欄のすぐ後に置き、Tab で入力欄から次に移れるようにする(削除より先)。
           吹き出しの位置の基準にするため relative にする -->
      <div class="relative flex min-w-0 flex-1 flex-col gap-1">
        <!-- daisyUI の入力欄の最低の高さ(5rem)は外し、1行のメモは1行分の高さにする。
             折りたたんでいる間は、下の端を薄くして続きがあることを示す -->
        <textarea
          class={[
            "textarea textarea-ghost min-h-0 w-full",
            collapsible.collapsed && "mask-b-from-70%",
          ]}
          style:max-height={collapsible.collapsed ? `${collapsible.height}px` : null}
          rows="1"
          aria-label="メモ"
          value={memo.body}
          bind:this={textarea}
          oninput={(e) => memos.update(memo.id, { body: e.currentTarget.value })}
          onfocus={() => {
            collapsible.expand();
            bubble.update();
          }}
          onblur={(e) => {
            bubble.hideUnlessTo(e.relatedTarget);
            removeIfBlank();
          }}
          {@attach autosize}
          {@attach collapsible.attach}
          {@attach bubble.attachTextarea}></textarea>
        <!-- 押しても入力欄を選んだままにする(押した瞬間に入力欄から離れ、吹き出しが消えてしまうのを防ぐ)。
             URL は吹き出しのすぐそばの本文に見えているため、吹き出しには出さない(読み上げ用の名前にだけ入れる)。
             背景はカードより一段濃くし、本文と見分けやすくする -->
        {#if bubble.current}
          {@const current = bubble.current}
          <a
            class="link absolute z-10 w-max rounded-box border border-base-300 bg-base-200 px-3 py-1 text-sm shadow-sm"
            href={current.url}
            aria-label="リンクを開く: {current.url}"
            target="_blank"
            rel="noopener noreferrer"
            onpointerdown={(e) => e.preventDefault()}
            onblur={(e) => bubble.hideUnlessTo(e.relatedTarget)}
            {@attach bubble.attachBubble}
            {@attach (element) => bubble.place(element, current)}
          >
            リンクを開く ↗
          </a>
        {/if}
        {#if collapsible.long}
          <button
            class="btn btn-ghost btn-xs self-start"
            type="button"
            aria-expanded={collapsible.expanded}
            onclick={() => collapsible.toggle(article)}
          >
            {collapsible.expanded ? "たたむ" : "すべて表示"}
          </button>
        {/if}
      </div>
      <!-- 送れるのを待っているメモ(オフライン・送れなかったとき)に付ける印。どれが届いていないかを示す。
           ×の左に横に並べ、出し入れでカードの高さが変わらないようにする(1行のメモでも) -->
      <div class="flex items-center gap-1">
        {#if syncStatus.isWaiting(memo.id)}
          <WaitingMark />
        {/if}
        <button
          class="btn btn-ghost btn-square btn-sm"
          type="button"
          aria-label="削除"
          onclick={() => memos.moveToTrash(memo.id)}
        >
          ×
        </button>
      </div>
    </div>
  </div>
</article>
