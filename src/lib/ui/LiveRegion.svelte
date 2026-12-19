<script module lang="ts">
  // 知らせが出るときの動き(daisyUI の toast が、新しく入った知らせに付けるものと同じ)。
  // 囲みを置いたままにすると、toast はその中の知らせに動きを付けないため、知らせの側で付ける
  export const NOTICE_ENTER = "motion-safe:animate-[toast_0.25s_ease-out]";
</script>

<script lang="ts">
  import type { ClassValue } from "svelte/elements";
  import type { Snippet } from "svelte";

  // 読み上げの囲み(role="status")。知らせ(children)は shown の間だけ中に出し、囲みはいつも置いておく。
  // 囲みは、前からあって中身が変わったときに読まれるため(知らせと一緒に囲みごと出すと、読まれないことがある)。
  // 出していない間は、大きさのないまま並びの外に置き(absolute)、ほかの知らせと積んだときに間を空けない。
  // 知らせの枠(alert 等)は、囲みではなく children の側に置く。出すたびに新しく入る要素にしないと、
  // 出るときの動き(NOTICE_ENTER)が動かないため(囲みは置いたままで、動きは置いたときに1度だけ動く)。
  // class は、囲みに付ける(読み上げだけに伝えるときの sr-only 等)。
  // urgent: 急ぎの知らせの囲み。読んでいる途中でも、すぐ読む囲み(alert)にする(ふだんは、今の読み上げの後に読む status)。
  // 囲みの種類は途中で変えない(囲みを置いたままにするのと同じく、変えた直後の中身が読まれないことがあるため)。
  // 急ぎとふだんを行き来する知らせは、囲みを2つ置き、中身を移す(SyncStatus.svelte)
  let {
    shown,
    urgent = false,
    class: className,
    children,
  }: { shown: boolean; urgent?: boolean; class?: ClassValue; children: Snippet } = $props();
</script>

<div class={[className, !shown && "absolute"]} role={urgent ? "alert" : "status"}>
  {#if shown}
    {@render children()}
  {/if}
</div>
