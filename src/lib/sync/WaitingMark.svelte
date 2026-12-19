<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  // 読み上げ(aria-label)とマウスを重ねたとき(title)に出す言葉。
  // title だけでも読み上げに使われるが、title を読まない読み上げの仕組みもあるため、両方に付ける
  const LABEL = "未送信";
</script>

<!-- 送れるのを待っているメモのカードに付ける印(雲に上向きの矢印)。読み上げとマウスを重ねたときには、言葉で伝える。
     同期の知らせ(SyncStatus.svelte)と同じく、自動で送り直し、利用者がすることはないため、目立つ色にしない。
     濃さも同期の知らせと同じにする(薄くすると、明るいテーマで背景との差が小さくなるため)。
     カード(relative)の中にそのまま置くと、右の縁の上の方に、小さな丸い札として重ねて出す(半分ほどカードの外に出す)。
     印は、オフラインになったとき・送り終えたときに勝手に出入りするため、場所を取らず、本文の幅やカードの高さ・ボタンの位置を
     変えない(押そうとした所がずれないように)。縁に置けば、カードの中のどれにも重ならず、1行のカードでも窮屈にならない。
     角に置くと上へはみ出し、カードの間(8px)を越えて上のカードの線に掛かるため、縁の、カードの上の端より下に置く -->
<span
  class="absolute top-2.5 -right-2.5 z-10 flex rounded-full border border-line bg-base-100 p-0.5"
>
  <span class="text-base-content/70" role="img" aria-label={LABEL} title={LABEL}>
    <Icon size="sm">
      <path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9" />
      <path d="M12 21v-8" />
      <path d="m9 16 3-3 3 3" />
    </Icon>
  </span>
</span>
