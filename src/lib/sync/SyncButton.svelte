<script lang="ts">
  import IconButton from "../IconButton.svelte";
  import { syncNow } from "./sync";
  import { syncStatus } from "./sync-status.svelte";

  // 同期している最中か
  let syncing = $state(false);

  async function onclick() {
    syncing = true;
    // 前の結果を出している間に押されたら、いったん消す。同じ結果を出し直すだけでは文言が変わらず、
    // 読み上げの囲み(SyncStatus.svelte)が読まないため
    syncStatus.clearResult();
    try {
      syncStatus.showResult(await syncNow());
    } finally {
      syncing = false;
    }
  }
</script>

<!-- 同期ボタン。ほかの端末の変更を30秒待たずに見たいとき、送れたかを確かめたいときに押す。
     同期している間は押せなくし(押せないボタンの見た目で、アイコンが薄くなる)、アイコンを回し、読み上げには待っていると伝える。
     動きを減らす設定の端末では回さない(押せない見た目で、同期の最中だと分かる)。結果は同期の知らせ(SyncStatus.svelte。画面の下に重ねて出す)に出す -->
<IconButton
  label="同期"
  size="md"
  iconClass={{ "motion-safe:animate-spin": syncing }}
  inactive={syncing}
  aria-busy={syncing}
  {onclick}
>
  <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
  <path d="M21 3v5h-5" />
  <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
  <path d="M8 16H3v5" />
</IconButton>
