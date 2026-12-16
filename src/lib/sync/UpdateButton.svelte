<script lang="ts">
  import { updateApp } from "./update";

  // 新しい版に切り替える、更新ボタン。画面が古い(サーバーが 409 を返した)と分かったところに、その文言の終わりに続けて置く。
  // 文の一部に見えるよう、下線の付いた文字にする(枠のあるボタンにすると、文言と離れて見えたため)。色は周りの文言に合わせる。
  // 途中では折り返さない(「更新」と「する」が別の行に分かれないように。入らなければ、まとめて次の行に送る)。
  // 切り替えている間は押せなくし、切り替えられたら、画面を読み込み直すまでそのままにする(2度押させないように)。
  // 切り替えられなければ(オフライン等)、そう伝えて、もう一度押せるようにする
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
  class="link whitespace-nowrap disabled:cursor-default disabled:no-underline"
  disabled={busy}
  {onclick}>{busy ? "更新しています…" : "更新する"}</button
>{#if failed}<span role="alert">更新できませんでした。通信の状態を確認し、再度試してください。</span
  >{/if}
