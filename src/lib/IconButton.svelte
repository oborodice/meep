<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue, HTMLButtonAttributes } from "svelte/elements";
  import Icon from "./Icon.svelte";
  import { tooltip } from "./tooltip";

  // アイコンだけのボタン。何をするかは、読み上げと、マウスを重ねた・キーボードで選んだときの吹き出し(tooltip.ts)に名前(label)で伝える。
  // 大きさは Icon と同じく置く場所で2つ(md: 上の列・書く欄、sm: カード)。絵の線(path)は children で渡す。
  // busy の間は、アイコンを回る印に替え、読み上げにも伝える(aria-busy。待っていることが分かるように)。
  // 印は、inactive でも薄い色にしない(BusyLabel と同じ理由)。
  // ほか(押したとき等の処理・aria-expanded・popovertarget 等)は、そのままボタンに渡す(押したときの処理は、inactive の間は渡さない)。
  // element: ボタンの要素(使う側が、選んでいる場所をボタンに移すとき等に使う)。
  // title: 吹き出しの名前を、読み上げの名前と分けるとき(読み上げにだけ、どのメモのものか等を足すとき。渡さなければ label)
  // inactive: 今は押せないとき。押せない見た目にし、読み上げにも伝え(aria-disabled)、押しても何もしない。
  // disabled にはしない(app.css の .btn[aria-disabled="true"]。カードでは、選択が外れるとボタンごと隠れる)
  let {
    label,
    title,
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
  class={["btn btn-ghost btn-square btn-sm", className]}
  type="button"
  aria-label={label}
  aria-disabled={inactive}
  aria-busy={busy}
  onclick={inactive ? undefined : onclick}
  {@attach tooltip(title)}
  bind:this={element}
  {...rest}
>
  {#if busy}
    <span class="loading loading-spinner loading-sm text-base-content"></span>
  {:else}
    <Icon {size} class={iconClass}>{@render children()}</Icon>
  {/if}
</button>
