<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue, HTMLButtonAttributes } from "svelte/elements";
  import Icon from "./Icon.svelte";

  // アイコンだけのボタン。何をするかは、読み上げとマウスを重ねたとき(title)に名前(label)で伝える。
  // 大きさは Icon と同じく置く場所で2つ(md: 上の列・書く欄、sm: カード)。絵の線(path)は children で渡す。
  // busy の間は、アイコンを回る印に替える(待っていることが分かるように)。
  // ほか(押したとき等の処理・押せないか・aria-expanded・popovertarget 等)は、そのままボタンに渡す。
  // element: ボタンの要素(使う側が、選んでいる場所をボタンに移すとき等に使う)。
  // title: マウスを重ねたときの名前を、読み上げの名前と分けるとき(読み上げにだけ、どのメモのものか等を足すとき。既定は label)
  let {
    label,
    title = label,
    size,
    busy = false,
    class: className,
    iconClass,
    children,
    element = $bindable(),
    ...rest
  }: {
    label: string;
    title?: string;
    size: "sm" | "md";
    busy?: boolean;
    class?: ClassValue;
    iconClass?: ClassValue;
    children: Snippet;
    element?: HTMLButtonElement;
  } & Omit<HTMLButtonAttributes, "class" | "children" | "type" | "aria-label" | "title"> = $props();
</script>

<button
  class={["btn btn-ghost btn-square btn-sm", className]}
  type="button"
  aria-label={label}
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
