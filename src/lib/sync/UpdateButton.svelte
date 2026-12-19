<script lang="ts">
  import { updateApp } from "./update";

  // 新しい版に切り替える、更新ボタン。画面が古い(サーバが 409 を返した)と分かったところに、その文言の終わりに続けて置く。
  // 文の一部に見えるよう、下線の付いた文字にする(枠のあるボタンにすると、文言と離れて見えたため)。色は周りの文言に合わせる。
  // 途中では折り返さない(「更新」と「する」が別の行に分かれないように。入らなければ、まとめて次の行に送る)。
  // 切り替えている間は押せなくし、回る印を右の外に出す(場所を取らない。ボタンが広がって次の行に送られ、知らせがずれないように)。切り替えられたら、画面を読み込み直すまでそのままにする(2度押させないように)。
  // 押せなくするのは aria-disabled で、disabled にはしない(app.css の .btn[aria-disabled="true"] と同じ理由)。
  // 切り替えられなければ(オフライン等)、そう伝えて、もう一度押せるようにする。
  // 置く所はどれも、すぐ読む囲み(role="alert")の中で、囲みは中身が変わると全体を読み直す。
  // そのため、切り替えている間も文字は「更新する」のまま変えず(回る印は読み上げない。待っていることは aria-busy で伝える)、
  // 失敗の文にも囲みを付けない(付けると、外の囲みと2回読む)
  // element: ボタンの要素(画面が古くなったときに、使う側がボタンを選ぶため)。
  // covered: ボタンが、ほかのものの裏に隠れているか。その間は Tab で選べなくする
  let {
    element = $bindable(),
    covered = false,
  }: { element?: HTMLButtonElement; covered?: boolean } = $props();
  let busy = $state(false);
  let failed = $state(false);

  async function onclick() {
    busy = true;
    failed = false;
    if (await updateApp()) return;
    busy = false;
    failed = true;
  }
</script>

<button
  type="button"
  class="link relative whitespace-nowrap aria-disabled:cursor-default aria-disabled:no-underline"
  tabindex={covered ? -1 : undefined}
  aria-disabled={busy}
  aria-busy={busy}
  bind:this={element}
  onclick={busy ? undefined : onclick}
>
  更新する{#if busy}<span
      class="loading loading-spinner loading-xs absolute top-1/2 left-full ml-1 -translate-y-1/2"
      aria-hidden="true"
    ></span>{/if}
</button>{#if failed}<span>
    更新できませんでした。通信の状態を確認し、再度試してください。
  </span>{/if}
