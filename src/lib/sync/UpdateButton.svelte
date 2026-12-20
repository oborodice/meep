<script lang="ts">
  import { updateApp } from "./update";
  import { RETRY_MESSAGE } from "./outdated";
  import BusyLabel from "../ui/BusyLabel.svelte";

  // 新しい版に切り替える、更新ボタン。画面が古い(サーバが 409 を返した)と分かったところに、その文言の終わりに続けて置く。
  // 文の一部に見えるよう、下線の付いた文字にする(枠のあるボタンにすると、文言と離れて見えたため)。色は周りの文言に合わせる。
  // 途中では折り返さない(「更新」と「する」が別の行に分かれないように。入らなければ、まとめて次の行に送る)。
  // 切り替えている間は押せなくし、回る印を出す(BusyLabel。ボタンが広がって次の行に送られ、知らせがずれないように)。
  // 押せない間も文字は薄くならないため、印も周りの文言の色にする。切り替えられたら、画面を読み込み直すまでそのままにする(2度押させないように)。
  // 押せなくするのは aria-disabled で、disabled にはしない(app.css の .btn[aria-disabled="true"] と同じ理由)。
  // 切り替えられなければ(オフライン等)、そう伝えて、もう一度押せるようにする。
  // 置く所はどれも、すぐ読む囲み(role="alert")の中で、囲みは中身が変わると全体を読み直す。
  // そのため、切り替えている間も文字は「更新する」のまま変えず、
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
  class="link whitespace-nowrap aria-disabled:cursor-default aria-disabled:no-underline"
  tabindex={covered ? -1 : undefined}
  aria-disabled={busy}
  aria-busy={busy}
  bind:this={element}
  onclick={busy ? undefined : onclick}
>
  <BusyLabel {busy} size="xs" inheritColor>更新する</BusyLabel>
</button>{#if failed}<span>
    更新できませんでした。{RETRY_MESSAGE}
  </span>{/if}
