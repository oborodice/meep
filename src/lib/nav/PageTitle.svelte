<script lang="ts">
  // 上の列に出す、今の画面の名前(サイドバーを隠しても、今どこを見ているかが分かるように)。
  // 長い名前は1行で切り、マウスを乗せると全体を出す(title)。切れているときは押せるようにし、押すと折り返して全体を出す。
  // もう一度押すと畳む(スマホはマウスを乗せて全体を見られないため)
  let { title }: { title: string } = $props();

  // 名前が1行に収まらず切れているか
  let truncated = $state(false);
  // 名前を広げて、折り返して全体を出しているか。名前が変わったら(ほかの画面に移ったら)畳む
  let expanded = $derived.by(() => {
    void title;
    return false;
  });
  let element: HTMLElement | undefined = $state();

  // 畳んでいる間、切れているかを測る。名前・幅が変わるたびに測り直す。広げている間は測らず、切れている扱いのまま
  // (広げると折り返して切れなくなるが、押して畳めるよう、ボタンのまま残すため)。
  // 名前の欄が使える幅いっぱいに広がる置き方では、名前が変わっても欄の大きさは変わらず、大きさの変化だけでは測り直されないため、名前でも測り直す
  $effect(() => {
    const name = element;
    if (!name || expanded) return;
    void title;
    const measure = () => (truncated = name.scrollWidth > name.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(name);
    return () => observer.disconnect();
  });

  // ボタンを選んだまま、幅が広がって切れなくなりボタンが消えるなら、見出しを選ぶ(選択がページの頭に落ちないように)。
  // 消す前(画面を書き換える前)に選ぶ
  let heading: HTMLElement | undefined = $state();
  $effect.pre(() => {
    if (!truncated && element && document.activeElement === element) heading?.focus();
  });
</script>

<!-- 18pxの太字。「今どこにいるか」を示す見出しのため、本文(16px)より一段大きくし、太さだけで分けない。
     サインインした後に選べるようにする(tabindex="-1"。Tab では止まらない。App.svelte) -->
<h1 class="min-w-0 text-lg font-bold" tabindex="-1" bind:this={heading}>
  {#if truncated}
    <button
      type="button"
      class={["block w-full cursor-pointer text-left", expanded ? "wrap-break-word" : "truncate"]}
      aria-expanded={expanded}
      {title}
      onclick={() => (expanded = !expanded)}
      bind:this={element}
    >
      {title}
    </button>
  {:else}
    <span class="block truncate" {title} bind:this={element}>{title}</span>
  {/if}
</h1>
