<script lang="ts">
  import { applyTheme, readTheme, saveTheme, THEME_KEY } from "./theme";

  let choice = $state(readTheme());

  // ほかのタブで選び直されたら、このタブにも当てる(storage の知らせは、変えたタブ以外にだけ届く)
  function onstorage(e: StorageEvent) {
    if (e.key !== THEME_KEY && e.key !== null) return;
    choice = readTheme();
    applyTheme(choice);
  }
</script>

<svelte:window {onstorage} />

<!-- 幅は決めておく。daisyUI の select は(Chrome 等で)新しい形の選択欄(appearance: base-select)になり、
     幅を決めないと、選んだ文字に合わせて幅が変わって、右上の並びがずれるため。
     一番長い「ライト」「ダーク」(3文字)と矢印が収まる幅にする(狭いスマホで、左の題を縮めすぎないように)。文字の大きさに合わせて伸びるよう em で決める。
     開いた一覧の選択肢は折り返さない。一覧は選択欄の左端から右へ広がる形が先に試され、右上の端では幅が足りず、
     折り返して収まってしまうため。折り返さなければ、収まらないので、右端から左へ広がる形に切り替わる -->
<label class="flex items-center gap-2 text-sm">
  テーマ
  <select
    class="select select-sm w-[7em] [&_option]:whitespace-nowrap"
    bind:value={choice}
    onchange={() => saveTheme(choice)}
  >
    <option value="system">自動</option>
    <option value="light">ライト</option>
    <option value="dark">ダーク</option>
  </select>
</label>
