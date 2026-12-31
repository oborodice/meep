<script lang="ts">
  import SyncStatus from "../../sync/SyncStatus.svelte";
  import { syncStatus } from "../../sync/sync-status.svelte";
  import NotAttached from "../../images/attach/NotAttached.svelte";
  import { revealNewNotice } from "./reveal-new-notice";
  import TypedMemoGone from "../../memos/TypedMemoGone.svelte";
  import UndoRemoveImages from "../../memos/undo-offer/UndoRemoveImages.svelte";
  import UndoTrash from "../../memos/undo-offer/UndoTrash.svelte";
  import { focusFirst } from "../../focus/lost-focus";
  import Announcer from "../../ui/Announcer.svelte";

  // space: 一覧の下に空けておく余白(一番下まで動かしても、最後のカードが知らせに隠れないように。App.svelte が足す)。
  // 知らせが出たら、知らせの上の端から画面の下の端まで(知らせの下の空きも含める。選んだ所を、空きの分だけ知らせに掛けないように。
  // 高くても、スクロールする囲みの高さまで)広げ、消えても狭めない。狭めるとページが短くなり、一番下まで動かしていたときに、
  // ブラウザがスクロールの位置を詰めて、一覧が勝手に下へずれるため。一覧の最後に空きが残るだけで、困らない
  // actionsCovered: 知らせのボタンがサイドバーの裏に隠れているか(狭い画面で、引き出している間)。
  // その間は、ボタンと、長くて中を動かせる文言(ClosableNotice.svelte)を Tab で選べなくする(tabindex="-1")。inert にはしない。読み上げの囲みの中で、
  // ボタンが読み上げの対象から出入りすると、引き出すたびに知らせ全体を読み直すことがあるため)
  let {
    space = $bindable(0),
    actionsCovered = false,
  }: { space?: number; actionsCovered?: boolean } = $props();

  let scroller: HTMLElement;
  let toast: HTMLElement;
  // height: スクロールする囲みの高さ(知らせの下の空きも含む)。知らせが出ていなくても、空きの分の高さがある
  function grow(height: number) {
    if (toast.clientHeight === 0) return;
    space = Math.max(space, height);
  }

  // ほかの所を選んだとき・窓から離れただけのとき(まだスクロールできる)は、何もしない
  function keepFocusWhenFits({ relatedTarget }: FocusEvent) {
    if (relatedTarget === null && scroller.scrollHeight <= scroller.clientHeight) focusFirst();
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
     カードは、囲みの幅(一覧の列の最も広い幅まで)から、左右の余白を除いた幅。
     高さは、上の列の下に 3rem を残した所までにする(大きい文字のスマホで知らせが出たままでも、書いている行・選んだ所が見えるように)。
     それに収まらなければ(大きい文字で、知らせが2つ出たとき等)、積んだ知らせごとスクロールする。
     初めは一番下を見せる(文の終わりのボタンが、出たときに見えるように。下から上へ並べる囲みは、スクロールが下の端から始まる)。
     後から出た知らせは、見える所まで動かす(reveal-new-notice.ts)。
     スクロールする所は囲みの幅いっぱいにし(知らせの影が左右で切れないように)、知らせのほかでは、押す・払うを受けない。
     スクロールバーは出さない(押す・払うを受けない囲みのため、つかむと、後ろのページの文字を選んでしまう)。
     -webkit-scrollbar は、scrollbar-width を知らないブラウザ(Safari 18.1 まで)のため。
     知らせの上に 1px 空ける(読み上げだけに伝える囲みが 1px はみ出し、収まっているときにもスクロールできて、ホイールをページに渡せないため)。
     スクロールする所は、中にボタンがなければ、ブラウザが Tab で止める(Chromium で確かめた。Safari では確かめていない)。サイドバーの裏に隠れている間は、ボタンと同じく止めない。
     選んでいて、知らせが消えた・収まったためにスクロールできなくなると、ブラウザが選択を外すため、見出しを選ぶ -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex (付けるのは -1 だけ) -->
<div
  class="pointer-events-none absolute inset-x-0 bottom-0 flex max-h-[calc(100%-3rem)] flex-col-reverse overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
  tabindex={actionsCovered ? -1 : undefined}
  data-notices
  bind:this={scroller}
  bind:clientHeight={() => space, grow}
  onblur={keepFocusWhenFits}
  {@attach revealNewNotice}
>
  <div
    class="toast pointer-events-auto static mx-auto mt-px mb-4 max-w-[calc(min(100%,var(--container-column))_-_4*var(--spacing-gutter))]"
    bind:this={toast}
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
</div>
