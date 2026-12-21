<script lang="ts">
  import SyncStatus from "../sync/SyncStatus.svelte";
  import { syncStatus } from "../sync/sync-status.svelte";
  import UndoTrash from "../memos/UndoTrash.svelte";
  import Announcer from "../ui/Announcer.svelte";

  // space: 一覧の下に空けておく余白(一番下まで動かしても、最後のカードが知らせに隠れないように。App.svelte が足す)。
  // 知らせが出たら、知らせの上の端から画面の下の端まで(知らせの下の空きも含める。選んだ所を、空きの分だけ知らせに掛けないように)
  // 広げ、消えても狭めない。狭めるとページが短くなり、一番下まで動かしていたときに、
  // ブラウザがスクロールの位置を詰めて、一覧が勝手に下へずれるため。一覧の最後に空きが残るだけで、困らない
  // actionsCovered: 知らせのボタンがサイドバーの裏に隠れているか(狭い画面で、引き出している間)。
  // その間は、ボタンを Tab で選べなくする(tabindex="-1")。inert にはしない。読み上げの囲みの中で、
  // ボタンが読み上げの対象から出入りすると、引き出すたびに知らせ全体を読み直すことがあるため)
  let {
    space = $bindable(0),
    actionsCovered = false,
  }: { space?: number; actionsCovered?: boolean } = $props();

  let toast: HTMLElement;
  function grow(height: number) {
    if (height === 0) return;
    space = Math.max(space, height + parseFloat(getComputedStyle(toast).bottom));
  }
</script>

<!-- 知らせ(同期の知らせ・ゴミ箱の取り消し)は、画面の下に重ねて出す。一覧の流れの中に出すと、
     出し入れのたびに書く欄や一覧が上下にずれ、押そうとした所が動くため(同期の知らせは、利用者が何もしなくても出入りする)。
     同時に出たときは縦に積み、取り消し(押したばかりの操作の知らせ)を下にする。
     画面が古い間は、書く欄・カードと同じく、取り消しも操作できなくする(同期の知らせの更新ボタンは押せる)。
     広い画面では、横に並べたサイドバー(z-10)より手前に出す(左の端が隠れないように)。
     狭い画面では、引き出したサイドバーより後ろにする(サイドバーの下の項目を隠さないように)。
     幅は文言に合わせ、カードより左右とも列の余白の分だけ狭い幅までにする(カードと同じ幅だと、端がそろい、一覧のカードの1枚に見えるため)。
     カードは、狭い画面では画面の幅から、広い画面では一覧の列の最も広い幅から、左右の余白を除いた幅 -->
<div
  class="toast toast-center max-w-[calc(min(100vw,var(--container-column))_-_4*var(--spacing-gutter))] md:z-20"
  bind:this={toast}
  bind:clientHeight={() => space, grow}
>
  <SyncStatus {actionsCovered} />
  <div class="contents" inert={syncStatus.outdated}>
    <UndoTrash {actionsCovered} />
  </div>
  <!-- 消える所の外に置き、引き出している間も読まれるように -->
  <Announcer />
</div>
