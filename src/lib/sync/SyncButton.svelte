<script lang="ts">
  import RefreshIcon from "@lucide/svelte/icons/refresh-cw";
  import { prefersReducedMotion } from "svelte/motion";
  import { session } from "../auth/session.svelte";
  import { announce } from "../ui/Announcer.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { onReadable, readable } from "../ui/readable";
  import { firstReceipt } from "./first-receipt.svelte";
  import { syncNow } from "./sync";
  import { syncStatus, type SyncOutcome } from "./sync-status.svelte";
  import { shownNoticeText } from "./SyncStatus.svelte";

  // 押してから、終わるまでか
  let pressed = $state(false);
  const syncing = $derived(pressed || firstReceipt.busy);

  // 押す前からの知らせ(standing)が出たままで、結果が画面に出ないとき、読み上げだけに伝える(押しても何も起きないように思われないため)。
  // 文が変わっていれば、変わった知らせか、知らせとして出た結果が読まれるため、伝えない。
  // 押したときに知らせがなければ、結果か、同期している間に出た知らせが読まれるため、伝えない。
  // モーダルの dialog が開いていれば、閉じるのを待ち、そのときに見る(待つ間に送れて、送れていない知らせが消えていることがあるため)。
  // 待つ間にした操作の結果が画面に出ていれば、それを消さないように、伝えない(background)。
  // 端末に保存できず、書き直しを待っているものがあれば、できたとは伝えない(それは送れていないため)。
  // サインインが要るときは伝えない(サインインし直した後には、古い結果のため)
  function announceBehind(standing: string | undefined, outcome: SyncOutcome) {
    if (standing === undefined) return;
    const say = () => {
      if (shownNoticeText() !== standing || session.signInRequired) return;
      if (outcome === "done" && syncStatus.writesFailing) return;
      announce(outcome === "done" ? "同期しました。" : "同期できませんでした。", {
        background: true,
      });
    };
    if (readable()) say();
    else onReadable(say);
  }

  async function onclick() {
    pressed = true;
    // 前の結果を出している間に押されたら、いったん消す。同じ結果を出し直すだけでは文言が変わらず、
    // 読み上げの囲み(SyncStatus.svelte)が読まないため
    syncStatus.clearResult();
    // 消した後に読む(前の結果を、出たままの知らせと取り違えないように)
    const standing = shownNoticeText();
    try {
      const outcome = await syncNow();
      // 初めての受け取りが終わっていない間は、できなかったことを、受け取れていない知らせが伝える。
      // 結果にも残すと、ほかのタブが受け取り終えたときに、隠れていた「同期できませんでした。」が出て、
      // 次の受け取り(sync.ts の PULL_INTERVAL_MS)まで残ることがある
      if (firstReceipt.state === null) syncStatus.showResult(outcome);
      announceBehind(standing, outcome);
    } finally {
      pressed = false;
    }
  }
</script>

<!-- 同期ボタン。ほかの端末の変更を、定期の受け取り(sync.ts の PULL_INTERVAL_MS)を待たずに見たいとき、送れたかを確かめたいときに押す。
     同期している間(初めての受け取りは、自動でも。first-receipt.svelte.ts)は押せなくし、アイコンを回し、読み上げには待っていると伝える。回るアイコンは、薄い色にしない(BusyLabel と同じ理由)。
     動きを減らす設定の端末では回さず、アイコンを回る印に替える(押せない見た目だけでは伝わらないため。BusyLabel と同じ理由。
     印は、動きを減らす設定では止まる。app.css)。結果は同期の知らせ(SyncStatus.svelte。画面の下に重ねて出す)に出し、
     ほかの知らせが出たままなら、読み上げだけに伝える -->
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
