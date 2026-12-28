<script lang="ts">
  import RefreshIcon from "@lucide/svelte/icons/refresh-cw";
  import { prefersReducedMotion } from "svelte/motion";
  import IconButton from "../ui/IconButton.svelte";
  import { firstReceipt } from "./first-receipt.svelte";
  import { syncNow } from "./sync";
  import { syncStatus } from "./sync-status.svelte";

  // 押してから、終わるまでか
  let pressed = $state(false);
  const syncing = $derived(pressed || firstReceipt.busy);

  async function onclick() {
    pressed = true;
    // 前の結果を出している間に押されたら、いったん消す。同じ結果を出し直すだけでは文言が変わらず、
    // 読み上げの囲み(SyncStatus.svelte)が読まないため
    syncStatus.clearResult();
    try {
      const outcome = await syncNow();
      // 初めての受け取りが終わっていない間は、できなかったことを、受け取れていない知らせが伝える。
      // 結果にも残すと、ほかのタブが受け取り終えたときに、隠れていた「同期できませんでした。」が出てしまう
      if (firstReceipt.state === null) syncStatus.showResult(outcome);
    } finally {
      pressed = false;
    }
  }
</script>

<!-- 同期ボタン。ほかの端末の変更を、定期の受け取り(sync.ts の PULL_INTERVAL_MS)を待たずに見たいとき、送れたかを確かめたいときに押す。
     同期している間(初めての受け取りは、自動でも。first-receipt.svelte.ts)は押せなくし、アイコンを回し、読み上げには待っていると伝える。回るアイコンは、薄い色にしない(BusyLabel と同じ理由)。
     動きを減らす設定の端末では回さず、アイコンを回る印に替える(押せない見た目だけでは伝わらないため。BusyLabel と同じ理由。
     印は、動きを減らす設定では止まる。app.css)。結果は同期の知らせ(SyncStatus.svelte。画面の下に重ねて出す)に出す -->
<IconButton
  icon={RefreshIcon}
  label="同期"
  size="md"
  iconClass={{ "motion-safe:animate-spin text-base-content": syncing }}
  busy={syncing && prefersReducedMotion.current}
  inactive={syncing}
  aria-busy={syncing}
  {onclick}
/>
