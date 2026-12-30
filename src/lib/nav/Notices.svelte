<script lang="ts">
  import SyncStatus from "../sync/SyncStatus.svelte";
  import { syncStatus } from "../sync/sync-status.svelte";
  import NotAttached from "../images/attach/NotAttached.svelte";
  import TypedMemoGone from "../memos/TypedMemoGone.svelte";
  import UndoRemoveImages from "../memos/undo-offer/UndoRemoveImages.svelte";
  import UndoTrash from "../memos/undo-offer/UndoTrash.svelte";
  import Announcer from "../ui/Announcer.svelte";

  // space: 一覧の下に空けておく余白(一番下まで動かしても、最後のカードが知らせに隠れないように。App.svelte が足す)。
  // 知らせが出たら、知らせの上の端から画面の下の端まで(知らせの下の空きも含める。選んだ所を、空きの分だけ知らせに掛けないように)
  // 広げ、消えても狭めない。狭めるとページが短くなり、一番下まで動かしていたときに、
  // ブラウザがスクロールの位置を詰めて、一覧が勝手に下へずれるため。一覧の最後に空きが残るだけで、困らない
  // actionsCovered: 知らせのボタンがサイドバーの裏に隠れているか(狭い画面で、引き出している間)。
  // その間は、ボタンと、長くて中を動かせる文言(ClosableNotice.svelte)を Tab で選べなくする(tabindex="-1")。inert にはしない。読み上げの囲みの中で、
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

<!-- 知らせ(同期の知らせ・入力中のメモが消えた知らせ・画像を添付できなかった知らせ・外した画像とゴミ箱の取り消し・画面にも出す操作の結果)は、画面の下に重ねて出す。一覧の流れの中に出すと、
     出し入れのたびに書く欄や一覧が上下にずれ、押そうとした所が動くため(同期の知らせは、利用者が何もしなくても出入りする)。
     同時に出たときは縦に、書いた順に積み、取り消し(押したばかりの操作の知らせ)を一番下にする。操作の結果だけは、一番上に積む(Announcer.svelte)。
     画面が古い間は、書く欄・カードと同じく、取り消しも操作できなくする(同期の知らせの更新ボタンと、入力中のメモが消えた知らせ等の「閉じる」は押せる)。
     位置と幅は、AppShell.svelte が中身に合わせて置く囲みを基準にする。カードと真ん中がそろい、
     広い画面で横に並べたサイドバーにも掛からない。
     狭い画面では、引き出したサイドバーより後ろに出す(サイドバーの下の項目を隠さないように)。
     幅は文言に合わせ、カードより左右とも列の余白の分だけ狭い幅までにする(カードと同じ幅だと、端がそろい、一覧のカードの1枚に見えるため)。
     カードは、囲みの幅(一覧の列の最も広い幅まで)から、左右の余白を除いた幅 -->
<div
  class="toast toast-center absolute max-w-[calc(min(100%,var(--container-column))_-_4*var(--spacing-gutter))]"
  bind:this={toast}
  bind:clientHeight={() => space, grow}
>
  <SyncStatus {actionsCovered} />
  <TypedMemoGone {actionsCovered} />
  <NotAttached {actionsCovered} />
  <div class="contents" inert={syncStatus.outdated}>
    <UndoRemoveImages {actionsCovered} />
    <UndoTrash {actionsCovered} />
  </div>
  <!-- 消える所の外に置き、引き出している間も読まれるように -->
  <Announcer />
</div>
