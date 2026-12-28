<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { NOTICE_WITH_BUTTON } from "./LiveRegion.svelte";

  // 「元に戻す」のある知らせの中身。画面の下に重ねて出す(重ねる囲みは Notices.svelte)。出すたびに新しく作る(出るときの動きのため。LiveRegion.svelte)。
  // 指で触る端末(スマホ)では、「元に戻す」を指で押す高さにする(app.css の touch)。
  // text: 何をしたか。covered: 「元に戻す」がサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)。
  // hold・release: 消えるまでの時間を止める・数え直す。ほか(押したときの処理等)は、そのままボタンに渡す
  let {
    text,
    covered,
    hold,
    release,
    button = $bindable(),
    ...rest
  }: {
    text: string;
    covered: boolean;
    hold: () => void;
    release: () => void;
    button?: HTMLButtonElement;
  } & Pick<HTMLButtonAttributes, "onclick" | "onkeydown" | "onpointerdown"> & {
      [key: symbol]: Attachment<HTMLButtonElement>;
    } = $props();

  // 選んでいる間・マウスを乗せている間は、消えるまでの時間を止める。両方から離れたら、数え直す
  const held = { focused: false, hovered: false };
  function setHeld(by: keyof typeof held, value: boolean) {
    held[by] = value;
    if (held.focused || held.hovered) hold();
    else release();
  }
</script>

<!-- マウスを乗せている間は、消えるまでの時間を止めるだけで、操作ではない(操作は「元に戻す」のボタン) -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={NOTICE_WITH_BUTTON}
  onmouseenter={() => setHeld("hovered", true)}
  onmouseleave={() => setHeld("hovered", false)}
>
  <span class="wrap-anywhere">{text}</span>
  <button
    class="btn btn-sm button-frame not-pointer-fine:h-touch"
    type="button"
    tabindex={covered ? -1 : undefined}
    onfocus={() => setHeld("focused", true)}
    onblur={() => setHeld("focused", false)}
    {...rest}
    bind:this={button}
  >
    元に戻す
  </button>
</div>
