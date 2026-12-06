<script lang="ts">
  // 読み上げ(aria-label)とマウスを重ねたとき(title)に出す言葉。
  // title だけでも読み上げに使われるが、title を読まない読み上げの仕組みもあるため、両方に付ける
  const LABEL = "まだ送っていません";
</script>

<!-- 送れるのを待っているメモのカードに付ける印(雲に上向きの矢印)。読み上げとマウスを重ねたときには、言葉で伝える。
     上の1行(SyncStatus.svelte)と同じく、自動で送り直し、利用者がすることはないため、目立つ色にしない。
     濃さも上の1行と同じにする(薄くすると、明るいテーマで背景との差が小さくなるため) -->
<span class="text-base-content/70" role="img" aria-label={LABEL} title={LABEL}>
  <svg
    class="size-4"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9" />
    <path d="M12 21v-8" />
    <path d="m9 16 3-3 3 3" />
  </svg>
</span>
