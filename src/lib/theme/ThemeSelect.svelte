<script lang="ts">
  import { readTheme, saveTheme, THEME_KEY } from "./theme";

  let choice = $state(readTheme());
  let select: HTMLSelectElement;
  // 「テーマ」の文字を押し始めたときに、一覧が開いていたか
  let wasOpen = false;

  // 一覧が開いているか。開いているかを調べる書き方(:open)を知らないブラウザでは、開いていないとみなす
  function isOpen(): boolean {
    try {
      return select.matches(":open");
    } catch {
      return false;
    }
  }

  // 「テーマ」の文字を押すと選択欄の一覧が開く(label の働き)が、開いているときに押しても閉じなかった。
  // 押し始めにブラウザが一覧を閉じ(外を押したとみなす)、続く click で label がまた開くため。
  // 押し始めに開いていたら、その click では開かないようにする(選択欄そのもの・一覧の中を押したときは、ブラウザに任せる)
  function onpointerdown(e: PointerEvent) {
    wasOpen = !select.contains(e.target as Node) && isOpen();
  }

  function onclick(e: MouseEvent) {
    if (wasOpen) e.preventDefault();
    wasOpen = false;
  }

  // ほかのタブで選び直されたら、選択欄の表示を合わせる(画面に当てるのは App。theme.ts の followThemeElsewhere)
  function onstorage(e: StorageEvent) {
    if (e.key === THEME_KEY || e.key === null) choice = readTheme();
  }
</script>

<svelte:window {onstorage} />

<!-- 幅は決めておく。daisyUI の選択欄は(Chrome 等で)新しい形の選択欄(appearance: base-select)になり、
     幅を決めないと、選んだ文字に合わせて幅が変わって、選び直すたびに並びがずれるため。
     一番長い「ライト」「ダーク」(3文字)と矢印が収まる幅にする。文字の大きさに合わせて伸びるよう em で決める。
     開いた一覧の選択肢は折り返さない。一覧は選択欄の左端から右へ広がる形が先に試され、画面の右の端の近くでは
     幅が足りず、折り返して収まってしまうため。折り返さなければ、収まらないので、右端から左へ広がる形に切り替わる。
     文字は「テーマ」の文字と同じ14px(小さい選択欄の既定は12px)。
     指で触る端末(スマホ)では、指で押す高さにする(app.css の touch) -->
<!-- label の押したときの処理は、もう一度押したときに一覧を開き直さないためだけのもの。
     キーボードでは選択欄そのものを操作するため、label にキーの処理は要らない -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<label class="flex items-center gap-2 text-sm" {onpointerdown} {onclick}>
  テーマ
  <select
    bind:this={select}
    class="select select-sm w-[7em] text-sm not-pointer-fine:h-touch [&_option]:whitespace-nowrap"
    bind:value={choice}
    onchange={() => saveTheme(choice)}
  >
    <option value="system">自動</option>
    <option value="light">ライト</option>
    <option value="dark">ダーク</option>
  </select>
</label>
