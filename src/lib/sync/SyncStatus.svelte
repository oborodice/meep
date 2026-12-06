<script lang="ts">
  import { syncStatus } from "./sync-status.svelte";

  // 送れていないメモがあるときだけ出す。送れている・送っている途中(すぐ終わる)は何も出さない
  const message = $derived.by(() => {
    const { pending, online, failing } = syncStatus;
    if (pending === 0) return null;
    if (!online) return `オフラインです。${pending}件は、つながったら送ります`;
    if (failing) return `${pending}件をまだ送れていません。自動で送り直しています`;
    return null;
  });
</script>

<!-- どちらも自動で送り直し、利用者がすることはないため、目立つ色(赤・黄)にせず控えめな色にする -->
{#if message}
  <p class="text-sm text-base-content/70" role="status">{message}</p>
{/if}
