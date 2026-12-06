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

<label class="flex items-center gap-2 text-sm">
  表示
  <select class="select select-sm w-auto" bind:value={choice} onchange={() => saveTheme(choice)}>
    <option value="system">端末に合わせる</option>
    <option value="light">ライト</option>
    <option value="dark">ダーク</option>
  </select>
</label>
