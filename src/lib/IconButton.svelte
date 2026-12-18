<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue, HTMLButtonAttributes } from "svelte/elements";
  import Icon from "./Icon.svelte";

  // アイコンだけのボタン。何をするかは、読み上げとマウスを重ねたとき(title)に名前(label)で伝える。
  // 大きさは Icon と同じく置く場所で2つ(md: 上の列・書く欄、sm: カード)。絵の線(path)は children で渡す。
  // busy の間は、アイコンを回る印に替える(待っていることが分かるように)。
  // ほか(押したとき等の処理・aria-expanded・popovertarget 等)は、そのままボタンに渡す(押したときの処理は、inactive の間は渡さない)。
  // element: ボタンの要素(使う側が、選んでいる場所をボタンに移すとき等に使う)。
  // title: マウスを重ねたときの名前を、読み上げの名前と分けるとき(読み上げにだけ、どのメモのものか等を足すとき。既定は label)
  // inactive: 今は押せないとき。押せない見た目にし、読み上げにも伝え(aria-disabled)、押しても何もしない。
  // disabled にはしない(押した後に押せなくすると、選択がボタンからページへ外れ、カードではボタンごと隠れ、
  // 大きく見る画面では矢印キーも効かなくなるため)。daisyUI の押せない見た目(btn-disabled)は、押しを下へ素通りさせる
  // (下の何もない所を押したことになり、選択が外れる)ため、押しを受けるよう戻す。カーソルは、押せる印(指の形)にしない
  let {
    label,
    title = label,
    size,
    busy = false,
    inactive,
    class: className,
    onclick,
    iconClass,
    children,
    element = $bindable(),
    ...rest
  }: {
    label: string;
    title?: string;
    size: "sm" | "md";
    busy?: boolean;
    inactive?: boolean;
    class?: ClassValue;
    iconClass?: ClassValue;
    children: Snippet;
    element?: HTMLButtonElement;
  } & Omit<
    HTMLButtonAttributes,
    "class" | "children" | "type" | "aria-label" | "aria-disabled" | "title"
  > = $props();
</script>

<button
  class={[
    "btn btn-ghost btn-square btn-sm",
    inactive && "btn-disabled pointer-events-auto cursor-default",
    className,
  ]}
  type="button"
  aria-label={label}
  aria-disabled={inactive}
  onclick={inactive ? undefined : onclick}
  {title}
  bind:this={element}
  {...rest}
>
  {#if busy}
    <span class="loading loading-spinner loading-sm"></span>
  {:else}
    <Icon {size} class={iconClass}>{@render children()}</Icon>
  {/if}
</button>
