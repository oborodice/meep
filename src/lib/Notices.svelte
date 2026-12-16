<script lang="ts">
  import SyncStatus from "./sync/SyncStatus.svelte";
  import { syncStatus } from "./sync/sync-status.svelte";
  import UndoTrash from "./memos/UndoTrash.svelte";

  // space: 一覧の下に空けておく余白(一番下まで動かしても、最後のカードが知らせに隠れないように。App.svelte が足す)。
  // 知らせが出たら、その高さまで広げ、消えても狭めない。狭めるとページが短くなり、一番下まで動かしていたときに、
  // ブラウザがスクロールの位置を詰めて、一覧が勝手に下へずれるため。一覧の最後に空きが残るだけで、困らない
  let { space = $bindable(0) }: { space?: number } = $props();
</script>

<!-- 知らせ(同期の知らせ・ゴミ箱の取り消し)は、画面の下に重ねて出す。一覧の流れの中に出すと、
     出し入れのたびに書く欄や一覧が上下にずれ、押そうとした所が動くため(同期の知らせは、利用者が何もしなくても出入りする)。
     同時に出たときは縦に積み、取り消し(押したばかりの操作の知らせ)を下にする。
     画面が古い間は、書く欄・カードと同じく、取り消しも操作できなくする(同期の知らせの更新ボタンは押せる) -->
<div
  class="toast toast-center"
  bind:clientHeight={() => space, (height) => (space = Math.max(space, height))}
>
  <SyncStatus />
  <div class="contents" inert={syncStatus.outdated}>
    <UndoTrash />
  </div>
</div>
