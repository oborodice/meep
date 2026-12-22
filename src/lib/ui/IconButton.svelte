<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue, HTMLButtonAttributes } from "svelte/elements";
  import Icon from "./Icon.svelte";
  import { tooltip } from "./tooltip";

  // アイコンだけのボタン。何をするかは、読み上げと、マウスを重ねた・キーボードで選んだときの吹き出し(tooltip.ts)に名前(label)で伝える。
  // 大きさは Icon と同じく置く場所で2つ(md: 上の列・書く欄・カードの下の列、sm: カードの右上・本文の下・画像のサムネイル)。絵の線(path)は children で渡す。
  // 形(variant)は2つ。ghost: 枠のない四角(上の列・書く欄・カード)。thumbnail: サムネイルに重ねる小さな丸(画像を外す「×」等)。
  // ghost は 32px 四方。指で触る端末(スマホ)では、押せる所を、指で押す大きさ(app.css の touch。44px)にする。
  // md はボタンごと大きくする。sm は、見た目と場所を変えず、周りへ透明な広がり(before)で 6px ずつ広げる
  // (ボタンごと大きくすると、カードの「×」が内側へずれ、下の列の日時の右の端とそろわなくなるため)。
  // sm の周りは、広がりが隣の押せる所に掛からないよう、使う側で空ける。
  // thumbnail の押せる所は、見た目(24px)の周りへ透明な広がり(before)で 4px ずつ広げ、アイコンを真ん中にした 32px 四方にする
  // (指で押しやすいように)。
  // どちらの広がりも、ボタンの枠(1px)の内側から測るため、その分だけ多く外へ出す。
  // thumbnail は、使う側が位置を指定して重ね(広がりはボタンを基準に置くため)、置く側の要素をその位置の基準にする。
  // busy の間は、アイコンを、同じ大きさの回る印に替え、読み上げにも伝える(aria-busy。待っていることが分かるように)。
  // 印は、inactive でも薄い色にしない(BusyLabel と同じ理由)。
  // ほか(押したとき等の処理・aria-expanded・popovertarget 等)は、そのままボタンに渡す(押したときの処理は、inactive の間は渡さない)。
  // element: ボタンの要素(使う側が、選んでいる場所をボタンに移すとき等に使う)。
  // title: 吹き出しの名前を、読み上げの名前と分けるとき(読み上げにだけ、どのメモのものか等を足すとき。渡さなければ label)
  // inactive: 今は押せないとき。押せない見た目にし、読み上げにも伝え(aria-disabled)、押しても何もしない。
  // disabled にはしない(app.css の、押せないボタンの決まり。カードでは、選択が外れるとボタンごと隠れる)
  let {
    label,
    title,
    size,
    variant = "ghost",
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
    variant?: "ghost" | "thumbnail";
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
    variant === "ghost"
      ? [
          "btn btn-ghost btn-square btn-sm",
          size === "md"
            ? "not-pointer-fine:size-touch"
            : "not-pointer-fine:relative not-pointer-fine:before:absolute not-pointer-fine:before:-inset-1.75",
        ]
      : "btn btn-circle btn-xs before:absolute before:-inset-1.25",
    className,
  ]}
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
    <span
      class={[
        "loading loading-spinner text-base-content",
        size === "md" ? "loading-sm" : "loading-xs",
      ]}
    ></span>
  {:else}
    <Icon {size} class={iconClass}>{@render children()}</Icon>
  {/if}
</button>
