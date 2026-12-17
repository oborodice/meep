<script lang="ts">
  import LiveRegion, { NOTICE_ENTER } from "../LiveRegion.svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { memos } from "./memos.svelte";

  function undo() {
    memos.undoTrash();
  }
</script>

<!-- ゴミ箱に入れた直後だけ、画面の下に重ねて出す(重ねる囲みは Notices.svelte)。押せばゴミ箱から戻す(数秒で消える。その後もゴミ箱から戻せる)。
     続けて入れたときは、メモごとに出し直し、新しく入れたことが分かるようにする(ここで戻せるのは直前の1つだけ)。
     動きを減らす設定の端末では、動かさずに出す。出し直すのは囲みの中の知らせで、読み上げの囲みは置いたままにする -->
<LiveRegion shown={memos.justTrashed !== null}>
  {#key memos.justTrashed}
    <div
      class={["alert", NOTICE_ENTER]}
      in:fly|global={{ y: 16, duration: prefersReducedMotion.current ? 0 : 200 }}
    >
      <span>ゴミ箱に移動しました。</span>
      <button class="btn btn-sm" type="button" onclick={undo}>元に戻す</button>
    </div>
  {/key}
</LiveRegion>
