<script lang="ts" module>
  // 形ごとのボタンのクラス
  const SHAPES = {
    ghost: "btn btn-ghost btn-square btn-sm not-pointer-fine:size-touch",
    thumbnail:
      "btn btn-circle btn-xs before:absolute before:-inset-1.25 focus-visible:shadow-[0_0_0_5px_var(--color-base-100)] forced-colors:focus-visible:-outline-offset-3 aria-disabled:bg-base-200",
    viewer: "btn btn-circle not-pointer-fine:size-touch",
  };
</script>

<script lang="ts">
  import type { ClassValue, HTMLButtonAttributes } from "svelte/elements";
  import Icon, { type IconDrawing } from "./Icon.svelte";
  import { tooltip } from "./tooltip";

  // アイコンだけのボタン。何をするかは、読み上げと、マウスを重ねた・キーボードで選んだときの吹き出し(tooltip.ts)に名前(label)で伝える。
  // 大きさは Icon と同じく置く場所で2つ(md: 上の列・書く欄・カードの下の列・大きく見る画面・画面の下の知らせの「×」、sm: カードの右上・本文の下・画像のサムネイル・サイドバーの行)。絵は icon で渡す。
  // 形(variant)は3つ。ghost: 枠のない四角(上の列・書く欄・カード・サイドバーの行・画面の下の知らせ)。thumbnail: サムネイルに重ねる小さな丸(画像を外す「×」等)。
  // viewer: 大きく見る画面の、暗い背景に置く丸。
  // ghost は 32px 四方、viewer は 40px の丸。どちらも、指で触る端末(スマホ)では、指で押す大きさ(app.css の touch。44px)にする。
  // thumbnail の押せる所は、見た目(24px)の周りへ透明な広がり(before)で 4px ずつ広げ、アイコンを真ん中にした 32px 四方にする
  // (指で押しやすいように)。指で触る端末でも、これより広げない(幅 360px のスマホでは、サムネイルは 74px ほどで、
  // 押すと大きく見る所がなくなるため)。広がりは、ボタンの枠(1px)の内側から測るため、5px 外へ出す。
  // キーボードで選んだときの線(ボタンの 2px 外の、太さ 2px の文字の色)は写真の上に出るため、線の内と外に面の色を敷く
  // (5px。線の外へ 1px 出る)。敷かないと、線と似た色の写真(明るいテーマの黒い写真等)で、線が見えないため。
  // ハイコントラストの表示では影が消えるため、線を丸の内側(枠のすぐ内)に出し、丸の地の色で見分けられるようにする。
  // 押せない間(ダウンロードを待つ間)も、丸の地の色は透けさせない(daisyUI の押せない見た目では透け、線も回る印も写真に紛れるため)。
  // thumbnail は、使う側が位置を指定して重ね(広がりはボタンを基準に置くため)、置く側の要素をその位置の基準にする。
  // busy の間は、アイコンを、同じ大きさの回る印に替え、読み上げにも伝える(aria-busy。待っていることが分かるように)。
  // 印は、inactive でも薄い色にしない(BusyLabel と同じ理由)。viewer では、大きく見る画面の文字と同じ白にする。
  // ほか(押したとき等の処理・aria-expanded・popovertarget 等)は、そのままボタンに渡す(押したときの処理は、inactive の間は渡さない)。
  // element: ボタンの要素(使う側が、選んでいる場所をボタンに移すとき等に使う)。
  // title: 吹き出しの名前を、読み上げの名前と分けるとき(読み上げにだけ、どのメモのものか等を足すとき。渡さなければ label)
  // inactive: 今は押せないとき。押せない見た目にし、読み上げにも伝え(aria-disabled)、押しても何もしない(oninactiveclick を渡せば、代わりにそれを呼ぶ。押せない理由を伝えるとき)。
  // viewer では、丸とアイコンを、押せるときの色のまま半分の濃さにする(daisyUI の押せない見た目は、ページの上に置く前提の色で、
  // 暗い背景の上では、明るいテーマで溶けて消え、暗いテーマで押せるボタンより明るくなるため)。
  // ハイコントラストの表示では、daisyUI の、押せない印の文字の色(GrayText)のままにする。
  // ボタンごと薄くしないのは、選んだときの線と吹き出しまで薄くなるため。busy の間は、daisyUI の見た目のままにする(半分の濃さの丸では、明るいテーマで、白い印が紛れるため)。
  // disabled にはしない(app.css の、押せないボタンの決まり。カードでは、選択が外れるとボタンごと隠れる)
  let {
    icon,
    label,
    title,
    size,
    variant = "ghost",
    busy = false,
    inactive,
    class: className,
    onclick,
    oninactiveclick,
    iconClass,
    element = $bindable(),
    ...rest
  }: {
    icon: IconDrawing;
    label: string;
    title?: string;
    size: "sm" | "md";
    variant?: keyof typeof SHAPES;
    busy?: boolean;
    inactive?: boolean;
    oninactiveclick?: () => void;
    class?: ClassValue;
    iconClass?: ClassValue;
    element?: HTMLButtonElement;
  } & Omit<
    HTMLButtonAttributes,
    "class" | "children" | "type" | "aria-label" | "aria-disabled" | "title"
  > = $props();
</script>

<button
  class={[
    SHAPES[variant],
    variant === "viewer" &&
      !busy &&
      "not-forced-colors:aria-disabled:bg-base-200/50 not-forced-colors:aria-disabled:text-base-content/50",
    className,
  ]}
  type="button"
  aria-label={label}
  aria-disabled={inactive}
  aria-busy={busy}
  onclick={inactive ? oninactiveclick : onclick}
  {@attach tooltip(title)}
  bind:this={element}
  {...rest}
>
  {#if busy}
    <span
      class={[
        "loading loading-spinner",
        variant === "viewer" ? "text-white" : "text-base-content",
        size === "md" ? "loading-sm" : "loading-xs",
      ]}
      aria-hidden="true"
    ></span>
  {:else}
    <Icon {icon} {size} class={iconClass} />
  {/if}
</button>
