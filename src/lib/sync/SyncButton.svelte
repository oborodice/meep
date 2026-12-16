<script lang="ts">
  import Icon from "../Icon.svelte";
  import { syncNow } from "./sync";
  import { syncStatus } from "./sync-status.svelte";

  // 同期している最中か
  let syncing = $state(false);

  async function onclick() {
    syncing = true;
    try {
      syncStatus.showResult(await syncNow());
    } finally {
      syncing = false;
    }
  }
</script>

<!-- 同期ボタン。ほかの端末の変更を30秒待たずに見たいとき、送れたかを確かめたいときに押す。
     同期している間は押せなくし、アイコンを回す。結果は同期の知らせ(SyncStatus.svelte。画面の下に重ねて出す)に出す -->
<button
  type="button"
  class="btn btn-ghost btn-square btn-sm"
  aria-label="同期"
  title="同期"
  disabled={syncing}
  {onclick}
>
  <Icon size="md" class={{ "animate-spin": syncing }}>
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <path d="M8 16H3v5" />
  </Icon>
</button>
