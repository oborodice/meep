<script lang="ts" module>
  // メモのカードの枠。全てのメモのカードとゴミ箱のカードで揃える
  export const CARD_FRAME = "card isolate bg-base-100 border border-line selected-frame";
  // カードの中の並び。余白は daisyUI の既定(1.5rem)より詰める(カードが縦に大きくなりすぎ、スマホでは本文の幅も狭くなるため)。大きさは app.css の card
  export const CARD_BODY = "card-body gap-2 p-card";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLTextareaAttributes } from "svelte/elements";
  import { autosize } from "../../autosize";
  import CollapseToggle from "./CollapseToggle.svelte";
  import { Collapsible } from "./collapsible.svelte";
  import { replaceText } from "./replace-text";
  import LinkUnderlines from "./link/LinkUnderlines.svelte";

  // カードの本文の欄。全てのメモのカードとゴミ箱のカードで使い、見た目と折りたたみを揃える。
  // body: 本文。name: どのメモか(memoName。「全て表示」「折りたたむ」の読み上げの名前に入れる)。card: 「折りたたむ」で、画面の外に出た頭まで戻すカード。readonly: 読むだけ(ゴミ箱)。
  // textarea: 入力欄(呼ぶ側が bind:textarea で受け取る)。
  // children: 入力欄と「全て表示」の間に差し込むもの(全てのメモのカードの「リンクを開く」の吹き出し。入力欄のすぐ後に置き、Tab で移れるように)。
  // ほか(入力・選んだとき等の処理と、{@attach} で付ける仕組み)は、そのまま入力欄に渡す
  let {
    body,
    name,
    card,
    readonly = false,
    textarea = $bindable(),
    children,
    onfocus,
    ...rest
  }: {
    body: string;
    name: string;
    card: () => HTMLElement;
    readonly?: boolean;
    textarea?: HTMLTextAreaElement;
    children?: Snippet;
  } & Omit<HTMLTextareaAttributes, "value" | "class" | "style" | "rows" | "readonly"> = $props();

  // 長い本文は、決まった行数で止めて折りたたむ
  const collapsible = new Collapsible();

  // ほかの端末やタブで変わった本文は、下の value より先に(画面を書き換える前に)入れる。value に任せると、カーソルが終わりに移るため
  $effect.pre(() => {
    if (textarea) replaceText(textarea, body);
  });

  // 本文が変わったとき(入力・ほかの端末やタブからの変更)に確かめ直す。
  // ほかからの変更では入力のイベントが起きず、高さも合わせ直されないため、ここで合わせる
  $effect(() => {
    void body;
    collapsible.measure();
  });

  // 書ける欄は、全文を出す。
  // 読むだけの欄は、カーソルが終わりにあれば頭に戻す。本文を入れると(ほかの端末やタブからの変更でも)終わりに移り、
  // 選ぶとブラウザがそこまで送るが、たたんだ欄は、キーでは頭まで送り返せないため。
  // 選ぶ前に置いておかないのは、Safari には、置くと欄を選んでしまう版があるため(replace-text.ts)
  function onBodyFocus(field: HTMLTextAreaElement) {
    if (!readonly) collapsible.expand();
    else if (field.selectionStart === field.value.length) {
      field.setSelectionRange(0, 0);
      field.scrollTop = 0;
    }
  }
</script>

<!-- 吹き出しの位置の基準にする -->
<div class="relative flex min-w-0 flex-1 flex-col gap-1">
  <!-- 本文の URL に下線を引く。読むだけの欄(ゴミ箱)には引かない。リンクが要るメモはゴミ箱に入れないため、
       そこでは「リンクを開く」を出さず、押せるように見せない。
       daisyUI の入力欄の最低の高さ(5rem)は外し、1行のメモは1行分の高さにする。
       折りたたんでいる間は、下の端を薄くして続きがあることを示す(線も一緒に薄くするため、下線の囲みに付ける)。
       薄くする式は、Tailwind の下の端を薄くする専用のクラスを使わず、[] に直に書く(専用のクラスを使うと、使わない @property が多く出て CSS が大きくなるため)。
       書ける欄は、選んだら全文を出す(続きが隠れたまま書かないように) -->
  <LinkUnderlines
    body={readonly ? "" : body}
    class={[collapsible.collapsed && "mask-[linear-gradient(to_bottom,black_70%,transparent)]"]}
  >
    <textarea
      bind:this={textarea}
      class="textarea textarea-ghost min-h-0 w-full"
      style:max-height={collapsible.collapsed ? `${collapsible.height}px` : null}
      rows="1"
      aria-label="メモ"
      {readonly}
      value={body}
      {...rest}
      onfocus={(e) => {
        onBodyFocus(e.currentTarget);
        onfocus?.(e);
      }}
      {@attach autosize}
      {@attach collapsible.attach}
    ></textarea>
  </LinkUnderlines>
  {@render children?.()}
  <!-- ボタンを「リンクを開く」より手前に重ねる(押せる所の広がりが、文字の高いフォントで掛かっても、ボタンが受けるように。OpenLinkBubble.svelte) -->
  <CollapseToggle {collapsible} {card} {name} class="relative self-start" />
</div>
