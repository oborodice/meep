<script lang="ts">
  import { syncStatus } from "./sync-status.svelte";

  // 送れていないメモがあるときだけ出す。送れている・送っている途中(すぐ終わる)は何も出さない。
  // 送信待ちが1日より長く残っていたら、理由を問わず、ほかより先に目立たせて出す(裏で詰まっていることに気付けるように)
  const notice = $derived.by(() => {
    const { pending, online, failing, stale } = syncStatus;
    if (pending === 0) return null;
    if (stale) {
      return {
        text: `${pending}件を1日以上送れていません。通信の状態を確かめてください`,
        urgent: true,
      };
    }
    if (!online)
      return { text: `オフラインです。${pending}件は、つながったら送ります`, urgent: false };
    if (failing) {
      return { text: `${pending}件をまだ送れていません。自動で送り直しています`, urgent: false };
    }
    return null;
  });
</script>

<!-- ふだんは自動で送り直し、利用者がすることはないため、目立つ色(赤・黄)にせず控えめな色にする。
     1日より長く送れていないときは、利用者が通信を確かめる番なので、赤にする -->
{#if notice}
  <p class={["text-sm", notice.urgent ? "text-error" : "text-base-content/70"]} role="status">
    {notice.text}
  </p>
{/if}
