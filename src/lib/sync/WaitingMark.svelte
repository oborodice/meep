<script lang="ts">
  import CloudUploadIcon from "@lucide/svelte/icons/cloud-upload";
  import Icon from "../ui/Icon.svelte";

  // 読み上げ(aria-label)と、広い画面でマウスを重ねたとき(title)に出す言葉。
  // title だけでも読み上げに使われるが、title を読まない読み上げの仕組みもあるため、両方に付ける
  const LABEL = "未送信";
</script>

<!-- 送れるのを待っているメモのカードに付ける印(雲に上向きの矢印)。読み上げと、広い画面でマウスを重ねたときには、言葉で伝える。
     同期の知らせ(SyncStatus.svelte)と同じく、自動で送り直し、利用者がすることはないため、目立つ色にしない。
     濃さも同期の知らせと同じにする(薄くすると、明るいテーマで背景との差が小さくなるため)。
     カード(位置の基準)の中にそのまま置くと、右の縁の上の方に、小さな丸い札として重ねて出す(半分ほどカードの外に出す)。
     印は、オフラインになったとき・送り終えたときに勝手に出入りするため、場所を取らず、本文の幅やカードの高さ・ボタンの位置を
     変えない(押そうとした所がずれないように)。縁に置けば、1行のカードでも窮屈にならない。
     狭い画面では、カードの内側の余白が狭く、右上のボタンの押せる所の端に少し重なる(絵には重ならない)ため、押しを下のボタンに通す
     (外へずらすと、画面の右の端からはみ出し、ページが横に動くため)。代わりに、マウスを重ねても言葉は出ない。
     角に置くと上へはみ出し、カードの間(8px)を越えて上のカードの線に掛かるため、縁の、カードの上の端より下に置く -->
<span
  class="absolute top-2.5 -right-2.5 z-10 flex rounded-full border border-line bg-base-100 p-0.5 max-md:pointer-events-none"
>
  <span class="text-base-content/70" role="img" aria-label={LABEL} title={LABEL}>
    <Icon icon={CloudUploadIcon} size="sm" />
  </span>
</span>
