<script lang="ts" module>
  // これより長くかかっているときだけ出す(ms)。すぐ読める画像を開く・移るたびに、出しては消えて、ちらつかないように。
  // 約350KBの大きい画像1枚は、端末にあれば0.04秒、9Mbit/s の回線で0.35秒、1.6Mbit/s(遅い 4G)で1.8秒かかった(2026-12-28)。
  // 前後の画像も同時に読むため、画像の多いメモでは3倍ほどかかり、9Mbit/s でも出る
  export const LOADING_DELAY_MS = 500;
</script>

<script lang="ts">
  import LiveRegion from "../../ui/LiveRegion.svelte";

  // 画像を待っている(loading)印。待っている所の、真ん中に重ねる。
  // 大きく見る画面で、今見ている画像を読んでいる間のほか、その画面そのものを読み込んでいる間(ImageViewerHost)と、
  // カードに、枠を空けられない画像を付け足している間に出す(カードでは、ボタンの横に置き、読み上げには出さない。MemoCard)。
  // 置く側の要素を位置の基準にし、場所は取らない。押す・払う・拡大は、下の物に届くよう、印では受けない。
  // 読み上げは、印が出たときに1度だけ伝える。読み終えたことは伝えない
  // (読めなかったときは、そう伝えるため、何も伝えなければ読めている)
  // disc: どんな絵や文字の上でも見えるよう、黒い丸に載せるか。何にも重ならない所では外し、画像の枠の回る印と同じ、文字の色の印だけにする
  let { loading, disc = true }: { loading: boolean; disc?: boolean } = $props();

  // 今の読み込みが、長くかかっているか。読んでいない間を挟んだら(ほかの画像に移って戻った等)、待ち直す
  let long = $state(false);
  $effect(() => {
    if (!loading) return;
    const timer = setTimeout(() => (long = true), LOADING_DELAY_MS);
    return () => {
      clearTimeout(timer);
      long = false;
    };
  });
</script>

<!-- 丸の大きさと印は、大きく見る画面のボタン(IconButton の viewer)の、待っている間と揃える。
     丸の色は、テーマで変えず、読み込めなかった知らせ(ViewerImage)と同じにする(明るいテーマのボタンの丸は、白い絵の上で、白い印が紛れるため) -->
<LiveRegion shown={long}>
  <div
    class={[
      "pointer-events-none absolute inset-0 m-auto flex size-10 items-center justify-center not-pointer-fine:size-touch",
      disc && "rounded-full bg-black/70 text-white",
    ]}
  >
    <span class="loading loading-spinner loading-sm" aria-hidden="true"></span>
    <span class="sr-only">画像を読み込んでいます…</span>
  </div>
</LiveRegion>
