<script module lang="ts">
  import { tick } from "svelte";

  // 「元に戻す」を選んだまま知らせを出し直すときに、新しい「元に戻す」を選び直す(古いボタンごと、選択がページの頭に落ちないように)。
  // button: 今のボタンを返すもの(画面を書き換えた後に読む)
  export async function focusRedrawn(button: () => HTMLButtonElement | undefined): Promise<void> {
    await tick();
    button()?.focus({ preventScroll: true });
  }
</script>

<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { keepFocus } from "../focus/keep-focus";
  import { screenKeyboardShown } from "../focus/text-field";
  import { NOTICE_WITH_BUTTON } from "./LiveRegion.svelte";

  // 「元に戻す」のある知らせの中身。画面の下に重ねて出す(重ねる囲みは Notices.svelte)。出すたびに新しく作る(出るときの動きのため。LiveRegion.svelte)。
  // 指で触る端末(スマホ)では、「元に戻す」を指で押す高さにする(app.css の touch)。
  // text: 何をしたか。covered: 「元に戻す」がサイドバーの裏に隠れているか(その間は Tab で選べなくする。Notices.svelte)。
  // hold・release: 消えるまでの時間を止める・数え直す。
  // holdWhileTyping: 「元に戻す」を選ばずに出す知らせで、スマホのキーボードが出ている間も時間を止めるか(知らせはその裏に隠れるため。閉じてから数える)。ほか(押したときの処理等)は、そのままボタンに渡す
  let {
    text,
    covered,
    hold,
    release,
    holdWhileTyping = false,
    button = $bindable(),
    ...rest
  }: {
    text: string;
    covered: boolean;
    hold: () => void;
    release: () => void;
    holdWhileTyping?: boolean | (() => boolean);
    button?: HTMLButtonElement;
  } & Omit<
    HTMLButtonAttributes,
    "class" | "children" | "type" | "tabindex" | "onfocus" | "onblur" | "onpointerdown"
  > = $props();

  // 選んでいる間・マウスを乗せている間(・打っている間)は、消えるまでの時間を止める。どれからも離れたら、数え直す
  const held = { focused: false, hovered: false, typing: false };
  function setHeld(by: keyof typeof held, value: boolean) {
    if (held[by] === value) return;
    held[by] = value;
    if (Object.values(held).some(Boolean)) hold();
    else release();
  }
  // 出したときの値を使い続ける(選んだまま消える最中にも呼ばれ、そのときは、もう次の知らせの値に変わっているため)
  const given = untrack(() => holdWhileTyping);
  const holds = typeof given === "function" ? given : () => given;
  const checkTyping = () => setHeld("typing", screenKeyboardShown() && holds());
  onMount(checkTyping);
</script>

<svelte:document onfocusin={checkTyping} onfocusout={checkTyping} />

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
    onpointerdown={keepFocus}
    {...rest}
    bind:this={button}
  >
    元に戻す
  </button>
</div>
